import type { GeoPoint } from './distance'

/** One raw fix: [epoch ms, lat, lon, accuracy m, speed m/s, altitude m]. */
export type TrackRow = [number, number, number, number | null, number | null, number | null]

export const TRACK_PREFIX = 'run_track:'
/** Fixes per stored chunk (~2 min at 1 Hz); the open chunk is rewritten per batch. */
export const CHUNK_SIZE = 120
/** ~5.5 h at 1 Hz. Android's AsyncStorage holds 6 MB in total by default, and
 *  a full store would also block the snapshot, so a track must stay bounded.
 *  The database enforces the same limit. */
export const MAX_FIXES = 20000

export function chunkKey(trackKey: string, index: number | ''): string {
  return `${TRACK_PREFIX}${trackKey}:${index}`
}

export function chunkIndex(key: string): number {
  return Number(key.slice(key.lastIndexOf(':') + 1))
}

function round(value: number | null | undefined, decimals: number): number | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null
  const f = 10 ** decimals
  return Math.round(value * f) / f
}

/** Six decimals of latitude is ~0.1 m, well below GPS noise. */
export function toRow(p: GeoPoint): TrackRow {
  return [
    Math.round(p.timestamp),
    round(p.latitude, 6) ?? 0,
    round(p.longitude, 6) ?? 0,
    round(p.accuracy, 1),
    round(p.speed, 2),
    round(p.altitude, 1),
  ]
}

export function fromRow([timestamp, latitude, longitude, accuracy, speed, altitude]: TrackRow): GeoPoint {
  return { timestamp, latitude, longitude, accuracy, speed, altitude }
}
