import { beforeEach, describe, expect, it, vi } from 'vitest'

const disk = vi.hoisted(() => new Map<string, string>())
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getAllKeys: async () => [...disk.keys()],
    setItem: async (k: string, v: string) => void disk.set(k, v),
    multiGet: async (ks: string[]) => ks.map((k) => [k, disk.get(k) ?? null]),
    multiRemove: async (ks: string[]) => ks.forEach((k) => disk.delete(k)),
  },
}))

const fixes = (from: number, n: number) =>
  Array.from({ length: n }, (_, i) => ({
    timestamp: from + i, latitude: 0, longitude: 0, accuracy: 5,
  }))
/** A fresh module is what a restarted app sees: same disk, empty memory. */
const boot = async () => {
  vi.resetModules()
  return vi.importActual<typeof import('./trackStore')>('./trackStore')
}

beforeEach(() => disk.clear())

describe('trackStore', () => {
  it('keeps every fix in order across chunks and an app restart', async () => {
    let store = await boot()
    for (let t = 0; t < 1300; t += 5) store.appendTrack('a', fixes(t, 5))
    expect(await store.readTrack('a')).toHaveLength(1300)

    store = await boot()
    store.appendTrack('a', fixes(1300, 5))
    const times = (await store.readTrack('a')).map((r) => r[0])
    expect(times).toEqual(Array.from({ length: 1305 }, (_, i) => i))
  })

  it('prunes orphans but keeps live and queued runs', async () => {
    const store = await boot()
    for (const key of ['live', 'queued', 'orphan']) store.appendTrack(key, fixes(0, 3))
    disk.set('run_snapshot', '{}')
    await store.pruneTracks(['live', 'queued', null])
    expect(await store.readTrack('live')).toHaveLength(3)
    expect(await store.readTrack('queued')).toHaveLength(3)
    expect(await store.readTrack('orphan')).toHaveLength(0)
    expect(disk.has('run_snapshot')).toBe(true)
  })
})
