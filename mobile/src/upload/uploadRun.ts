import { durationMin } from '../lib/format'
import { supabase } from '../lib/supabase'
import { readTrack } from '../tracking/trackStore'
import type { Json } from '../lib/database.types'
import type { PendingRun } from './pending'

/** Bump when the distance rules change, so saved tracks say which computed them. */
const FILTER_VERSION = 2

const UNIQUE_VIOLATION = '23505'

/**
 * Insert the run as an ordinary web-compatible session + cardio detail.
 * Mirrors web useCreateSession (sessions first, then cardio_details, with a
 * compensating delete), plus idempotency: run.id is the client-generated
 * sessions.id, so a retry after a timed-out-but-landed insert hits a unique
 * violation and is treated as already uploaded instead of duplicating the
 * row. unified_load is a DB-generated column — never written.
 */
export async function uploadRun(run: PendingRun): Promise<void> {
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) throw new Error('Not authenticated')

  const { error } = await supabase.from('sessions').insert({
    id: run.id,
    user_id: auth.user.id,
    sport: run.sport,
    date: run.dateLocal,
    duration_min: durationMin(run.activeMs),
    rpe: run.rpe,
    notes: run.notes.trim() || null,
  })
  if (error && error.code !== UNIQUE_VIOLATION) throw error
  // UNIQUE_VIOLATION: a previous attempt landed server-side after the client
  // gave up. The session row is ours (UUID id) — just make sure details exist.

  const { error: detailError } = await supabase
    .from('cardio_details')
    .insert({ session_id: run.id, distance_m: Math.round(run.distanceM) })
  // UNIQUE_VIOLATION: the details landed earlier; only the track may be missing.
  if (detailError && detailError.code !== UNIQUE_VIOLATION) {
    // Don't leave a half-written session behind.
    const { error: rollbackError } = await supabase.from('sessions').delete().eq('id', run.id)
    if (rollbackError) {
      throw new Error(
        `Saving details failed and the incomplete session could not be removed — please delete it manually. (${detailError.message})`,
      )
    }
    throw detailError
  }
  await uploadTrack(run)
}

/** Last on purpose: a failure leaves the session in place and the run queued,
 *  so a retry only has the track left to send. */
async function uploadTrack(run: PendingRun): Promise<void> {
  if (!run.trackKey || !run.trackStats) return
  const raw = await readTrack(run.trackKey)
  if (raw.length === 0) return
  const { error } = await supabase.from('session_tracks').insert({
    session_id: run.id,
    filter_version: FILTER_VERSION,
    raw,
    stats: run.trackStats as unknown as NonNullable<Json>,
  })
  if (error && error.code !== UNIQUE_VIOLATION) {
    throw new Error(`The session was saved, but its GPS track was not. (${error.message})`)
  }
}
