import type { Segment } from './elapsed'

/**
 * Pure GPS distance accumulator with a jitter/teleport filter. No I/O, no
 * expo imports — tested in Node with vitest, same culture as web src/lib/scoring.
 *
 * Semantics are pinned by distance.test.ts; the numeric thresholds live in
 * FilterConfig so field calibration can tune them without touching the rules.
 */

export interface GeoPoint {
  latitude: number
  longitude: number
  /** metres, null when the platform doesn't report it */
  accuracy: number | null
  /** epoch ms, on the GPS clock (may differ from the phone's clock) */
  timestamp: number
  /** m/s, null when not reported */
  speed?: number | null
  /** metres, null when not reported */
  altitude?: number | null
  /** metres, null when not reported */
  altitudeAccuracy?: number | null
}

export interface FilterConfig {
  /** drop fixes with worse (larger) reported accuracy than this */
  maxAccuracyM: number
  /** displacement below this keeps the old anchor (GPS jitter gate) */
  minDisplacementM: number
  /** apparent speed above this is a jump: held until the next fix confirms it */
  maxSpeedMps: number
}

/** Running filter: the teleport gate is ~2:00 min/km — nobody runs faster. */
export const RUN_FILTER: FilterConfig = {
  maxAccuracyM: 25,
  minDisplacementM: 5,
  maxSpeedMps: 12.5, // ~2:00 min/km pace — nobody runs faster
}

/** Cycling filter: same accuracy/jitter gates, but a much higher teleport gate
 *  (~90 km/h) — cyclists descend far faster than 12.5 m/s and the run cap would
 *  wrongly discard legitimate fast fixes. */
export const BIKE_FILTER: FilterConfig = {
  maxAccuracyM: 25,
  minDisplacementM: 5,
  maxSpeedMps: 25, // ~90 km/h — descents are real
}

/** Backward-compat alias; the default matches running behavior. */
export const DEFAULT_FILTER: FilterConfig = RUN_FILTER

export function filterForSport(sport: 'run' | 'bike'): FilterConfig {
  return sport === 'bike' ? BIKE_FILTER : RUN_FILTER
}

/** Why metres may be missing. Saved with the track so a short run can be explained. */
export interface FilterStats {
  /** fixes that passed the accuracy and jump gates */
  accepted: number
  /** fixes dropped for poor reported accuracy */
  weak: number
  /** fixes that implied an impossible speed */
  jumps: number
  /** repeated or out-of-order fixes */
  stale: number
  /** longest silence between fixes while recording */
  maxGapMs: number
  /** segment start → first usable fix; null until there is one */
  startDelayMs: number | null
}

export interface DistanceState {
  totalM: number
  anchor: GeoPoint | null
  /** a suspected jump, waiting for the next fix to confirm or refute it */
  candidate: GeoPoint | null
  /** GPS timestamp of the newest fix seen, usable or not */
  lastFixAt: number | null
  /** phone clock minus GPS clock: the smallest (arrival − timestamp) seen */
  clockOffsetMs: number | null
  stats: FilterStats
}

export const initialDistanceState: DistanceState = {
  totalM: 0,
  anchor: null,
  candidate: null,
  lastFixAt: null,
  clockOffsetMs: null,
  stats: { accepted: 0, weak: 0, jumps: 0, stale: 0, maxGapMs: 0, startDelayMs: null },
}

const EARTH_RADIUS_M = 6371000

export function haversineM(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.latitude - a.latitude)
  const dLon = toRad(b.longitude - a.longitude)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(h))
}

/** Distance from a to b, or null when covering it would need an impossible speed. */
function reachable(a: GeoPoint, b: GeoPoint, cfg: FilterConfig): number | null {
  const d = haversineM(a, b)
  const dtSec = (b.timestamp - a.timestamp) / 1000
  return dtSec > 0 && d / dtSec <= cfg.maxSpeedMps ? d : null
}

/**
 * Fold one GPS fix into the accumulator. Rules, in order:
 *  1. not newer than the last fix → ignore (Android re-delivers batches)
 *  2. accuracy worse than the gate → ignore
 *  3. no anchor yet → this fix becomes the anchor, adds nothing
 *  4. a jump is pending → whichever of anchor/candidate this fix agrees with
 *     (the nearer one, if both) wins; the other is forgotten
 *  5. impossible speed from the anchor → hold as the candidate, keep the
 *     anchor: one bad fix must not cost the good distance on either side
 *  6. displacement below the jitter gate → keep the OLD anchor, so slow
 *     movement still accumulates once it drifts past the gate
 *  7. otherwise → add the haversine step and move the anchor
 */
export function advance(
  state: DistanceState,
  point: GeoPoint,
  cfg: FilterConfig = DEFAULT_FILTER,
): DistanceState {
  const stats = { ...state.stats }
  if (state.lastFixAt !== null && point.timestamp <= state.lastFixAt) {
    stats.stale++
    return { ...state, stats }
  }
  if (state.anchor !== null && state.lastFixAt !== null) {
    stats.maxGapMs = Math.max(stats.maxGapMs, point.timestamp - state.lastFixAt)
  }
  const next: DistanceState = { ...state, lastFixAt: point.timestamp, stats }

  // Deliberate: a null accuracy is trusted. Some OEM stacks omit it, and
  // dropping those fixes would zero the whole run; the jitter and speed gates
  // still bound the damage from a bad fix.
  if (point.accuracy !== null && point.accuracy > cfg.maxAccuracyM) {
    stats.weak++
    return next
  }
  if (next.anchor === null) {
    stats.accepted++
    return { ...next, anchor: point, candidate: null }
  }

  let anchor = next.anchor
  let step = reachable(anchor, point, cfg)
  if (next.candidate !== null) {
    const fromCandidate = reachable(next.candidate, point, cfg)
    if (fromCandidate !== null && (step === null || fromCandidate < step)) {
      anchor = next.candidate
      step = fromCandidate
    }
  }
  if (step === null) {
    stats.jumps++
    return { ...next, candidate: point }
  }

  stats.accepted++
  if (step < cfg.minDisplacementM) return { ...next, anchor, candidate: null }
  return { ...next, totalM: next.totalM + step, anchor: point, candidate: null }
}

/** Index of the recording segment that contains a phone-clock time, or -1. */
function segmentAt(segments: Segment[], at: number): number {
  return segments.findIndex((s) => at >= s.startedAt && (s.endedAt === null || at <= s.endedAt))
}

/**
 * Fold a delivered batch. A fix counts by when it was TAKEN, not when it
 * arrived: with the screen off Android may deliver late, and those metres are
 * real even if Pause or Finish was tapped in between.
 *
 * Crossing into another segment forgets the anchor, so movement during a pause
 * never counts. The anchor is re-checked every time because the clock estimate
 * improves as fixes arrive: that also evicts a cached, hours-old first fix.
 */
export function foldFixes(
  state: DistanceState,
  points: GeoPoint[],
  segments: Segment[],
  arrivedAt: number,
  cfg: FilterConfig = DEFAULT_FILTER,
): DistanceState {
  const clockOffsetMs = points.reduce(
    (min, p) => Math.min(min, arrivedAt - p.timestamp),
    state.clockOffsetMs ?? Infinity,
  )
  let s: DistanceState = points.length > 0 ? { ...state, clockOffsetMs } : state

  for (const p of points) {
    const segment = segmentAt(segments, p.timestamp + clockOffsetMs)
    if (segment === -1) {
      s = { ...s, lastFixAt: Math.max(s.lastFixAt ?? p.timestamp, p.timestamp) }
      continue
    }
    if (s.anchor && segmentAt(segments, s.anchor.timestamp + clockOffsetMs) !== segment) {
      s = { ...s, anchor: null, candidate: null }
      if (s.totalM === 0) s = { ...s, stats: { ...s.stats, startDelayMs: null } }
    }
    s = advance(s, p, cfg)
    if (s.anchor && s.stats.startDelayMs === null) {
      const startDelayMs = p.timestamp + clockOffsetMs - segments[segment].startedAt
      s = { ...s, stats: { ...s.stats, startDelayMs } }
    }
  }
  return s
}
