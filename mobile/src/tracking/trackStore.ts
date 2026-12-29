import AsyncStorage from '@react-native-async-storage/async-storage'
import type { GeoPoint } from '../lib/geo/distance'
import { CHUNK_SIZE, chunkIndex, chunkKey, MAX_FIXES, TRACK_PREFIX, toRow, type TrackRow } from '../lib/geo/track'

/**
 * Raw GPS track of each run, including the fixes the distance filter rejected,
 * so a wrong distance can be replayed and explained. Stored in chunks apart
 * from `run_snapshot`, which is rewritten on every batch and must stay small.
 *
 * Every failure here is swallowed: losing track detail must never stop a run.
 */

/** The chunk being filled. Null in a fresh process until the first append. */
let open: { key: string; index: number; rows: TrackRow[] } | null = null

// One chain, like the snapshot's, so chunk writes never land out of order.
let chain: Promise<void> = Promise.resolve()

function enqueue(job: () => Promise<void>): Promise<void> {
  chain = chain.then(job).catch((e) => console.warn('[trackStore]', e))
  return chain
}

async function chunkKeys(trackKey: string): Promise<string[]> {
  const prefix = chunkKey(trackKey, '')
  const keys = (await AsyncStorage.getAllKeys()).filter((k) => k.startsWith(prefix))
  return keys.sort((a, b) => chunkIndex(a) - chunkIndex(b))
}

export function appendTrack(trackKey: string, points: GeoPoint[]) {
  const rows = points.map(toRow)
  void enqueue(async () => {
    if (open?.key !== trackKey) {
      // New run, or the app was killed mid-run: continue after what's on disk.
      const last = (await chunkKeys(trackKey)).pop()
      open = { key: trackKey, index: last ? chunkIndex(last) + 1 : 0, rows: [] }
    }
    if (open.index * CHUNK_SIZE >= MAX_FIXES) return
    open.rows.push(...rows)
    await AsyncStorage.setItem(chunkKey(trackKey, open.index), JSON.stringify(open.rows))
    if (open.rows.length >= CHUNK_SIZE) open = { key: trackKey, index: open.index + 1, rows: [] }
  })
}

/** The whole track in order; empty when nothing was saved. */
export async function readTrack(trackKey: string): Promise<TrackRow[]> {
  await chain
  const entries = await AsyncStorage.multiGet(await chunkKeys(trackKey))
  return entries.flatMap(([, raw]) => (raw ? (JSON.parse(raw) as TrackRow[]) : [])).slice(0, MAX_FIXES)
}

export function deleteTrack(trackKey: string): Promise<void> {
  return enqueue(async () => {
    if (open?.key === trackKey) open = null
    await AsyncStorage.multiRemove(await chunkKeys(trackKey))
  })
}

/** Delete tracks that belong to no live or queued run. */
export function pruneTracks(keep: (string | null | undefined)[]): Promise<void> {
  const prefixes = keep.filter((k): k is string => !!k).map((k) => chunkKey(k, ''))
  return enqueue(async () => {
    const orphans = (await AsyncStorage.getAllKeys()).filter(
      (k) => k.startsWith(TRACK_PREFIX) && !prefixes.some((p) => k.startsWith(p)),
    )
    if (orphans.length > 0) await AsyncStorage.multiRemove(orphans)
  })
}
