import { beforeEach, describe, expect, it, vi } from 'vitest'

// A tiny in-memory Supabase: tables keyed by primary key, with switchable
// failures. uploadRun's retry rules are what's under test, not the client.
const db = vi.hoisted(() => ({
  tables: {} as Record<string, Map<string, Record<string, unknown>>>,
  fail: null as string | null,
}))
const track = vi.hoisted(() => ({ rows: [[1, 0, 0, 5, null, null]] as unknown[] }))

vi.mock('../tracking/trackStore', () => ({
  readTrack: async () => track.rows,
  deleteTrack: async () => {},
}))
vi.mock('../lib/supabase', () => ({
  supabase: {
    auth: { getUser: async () => ({ data: { user: { id: 'u1' } } }) },
    from: (name: string) => ({
      insert: async (row: Record<string, unknown>) => {
        if (db.fail === name) return { error: { code: '500', message: 'network' } }
        const table = (db.tables[name] ??= new Map())
        const id = String(row.id ?? row.session_id)
        if (table.has(id)) return { error: { code: '23505', message: 'duplicate' } }
        table.set(id, row)
        return { error: null }
      },
      delete: () => ({
        eq: async (_col: string, id: string) => {
          db.tables[name]?.delete(id)
          return { error: null }
        },
      }),
    }),
  },
}))

import { uploadRun } from './uploadRun'
import type { PendingRun } from './pending'

const run: PendingRun = {
  id: 's1',
  sport: 'run',
  dateLocal: '2026-01-02',
  activeMs: 1350000,
  distanceM: 5000.4,
  rpe: 5,
  notes: '',
  trackKey: 't1',
  trackStats: {
    accepted: 1, weak: 0, jumps: 0, stale: 0, maxGapMs: 0, startDelayMs: 0,
    clockOffsetMs: 0, segments: [], distanceM: 5000.4,
  },
}
const count = (t: string) => db.tables[t]?.size ?? 0

beforeEach(() => {
  db.tables = {}
  db.fail = null
  track.rows = [[1, 0, 0, 5, null, null]]
})

describe('uploadRun', () => {
  it('saves session, details and track, with duration to 0.1 min', async () => {
    await uploadRun(run)
    expect(db.tables.sessions.get('s1')?.duration_min).toBe(22.5)
    expect(count('cardio_details')).toBe(1)
    expect(count('session_tracks')).toBe(1)
  })

  it('a failed track keeps the session, and the retry adds only the track', async () => {
    db.fail = 'session_tracks'
    await expect(uploadRun(run)).rejects.toThrow('GPS track')
    expect([count('sessions'), count('cardio_details')]).toEqual([1, 1])

    db.fail = null
    await uploadRun(run)
    expect([count('sessions'), count('cardio_details'), count('session_tracks')]).toEqual([1, 1, 1])
    await uploadRun(run) // already complete: still succeeds
  })

  it('failed details still roll the session back', async () => {
    db.fail = 'cardio_details'
    await expect(uploadRun(run)).rejects.toBeTruthy()
    expect(count('sessions')).toBe(0)
  })

  it('uploads runs queued before tracks existed, and runs with an empty track', async () => {
    await uploadRun({ ...run, trackKey: undefined, trackStats: undefined })
    track.rows = []
    await uploadRun({ ...run, id: 's2' })
    expect(count('sessions')).toBe(2)
    expect(count('session_tracks')).toBe(0)
  })
})
