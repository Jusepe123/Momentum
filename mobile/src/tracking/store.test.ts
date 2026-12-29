import { beforeEach, describe, expect, it, vi } from 'vitest'

const disk = vi.hoisted(() => new Map<string, string>())
vi.mock('@react-native-async-storage/async-storage', () => ({
  default: {
    getAllKeys: async () => [...disk.keys()],
    getItem: async (k: string) => disk.get(k) ?? null,
    setItem: async (k: string, v: string) => void disk.set(k, v),
    removeItem: async (k: string) => void disk.delete(k),
    multiGet: async (ks: string[]) => ks.map((k) => [k, disk.get(k) ?? null]),
    multiRemove: async (ks: string[]) => ks.forEach((k) => disk.delete(k)),
  },
}))

const DEG_PER_M = 0.000008993216059187306
const pt = (northM: number, timestamp: number) => ({
  latitude: northM * DEG_PER_M, longitude: 0, accuracy: 5, timestamp,
})
const boot = async () => {
  vi.resetModules()
  const { useRunStore, flushSnapshot } =
    await vi.importActual<typeof import('./store')>('./store')
  return { run: () => useRunStore.getState(), flushSnapshot }
}

beforeEach(() => disk.clear())

describe('run store', () => {
  it('adds metres run before Pause even when they arrive after it', async () => {
    const { run } = await boot()
    run().start('run', '2026-01-02', 0)
    run().ingest([pt(0, 0)], 0)
    run().pause(10000)
    run().ingest([pt(10, 5000), pt(20, 10000), pt(30, 15000)], 15000)
    expect(run().distance.totalM).toBeCloseTo(20, 6)
  })

  it('ignores fixes once finished', async () => {
    const { run } = await boot()
    run().start('run', '2026-01-02', 0)
    run().ingest([pt(0, 0)], 0)
    run().finish(10000)
    run().ingest([pt(10, 5000)], 15000)
    expect(run().distance.totalM).toBe(0)
  })

  it('continues the same run and track after the app is killed', async () => {
    let app = await boot()
    app.run().start('run', '2026-01-02', 0)
    app.run().ingest([pt(0, 0), pt(10, 5000)], 5000)
    const { trackKey } = app.run()
    await app.flushSnapshot()

    app = await boot()
    await app.run().ensureHydrated()
    app.run().ingest([pt(20, 10000)], 10000)
    expect(app.run().trackKey).toBe(trackKey)
    expect(app.run().distance.totalM).toBeCloseTo(20, 6)
  })

  it('resumes a run saved by the previous app version', async () => {
    disk.set('run_snapshot', JSON.stringify({
      status: 'recording', sport: 'run', segments: [{ startedAt: 0, endedAt: null }],
      distance: { totalM: 100, anchor: pt(0, 0) }, dateLocal: '2026-01-02', uploadId: null,
    }))
    const { run } = await boot()
    await run().ensureHydrated()
    run().ingest([pt(10, 5000)], 5000)
    expect(run().distance.totalM).toBeCloseTo(110, 6)
  })
})
