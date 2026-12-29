import * as Location from 'expo-location'
import { Alert, PermissionsAndroid, Platform } from 'react-native'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { LOCATION_TASK } from './locationTask'
import { pruneTracks } from './trackStore'
import { listPending } from '../upload/pending'
import { flushSnapshot, useRunStore, type RecorderSport } from './store'
import { dismissRunNotification, updateRunNotification } from './notification'
import { activeElapsedMs } from '../lib/geo/elapsed'
import { todayLocalISO } from '../lib/dates'
import { sportColor } from '../theme'

export type StartResult = { ok: true } | { ok: false; message: string }

const BATTERY_PROMPT_KEY = 'battery_prompt_shown'

/**
 * Full start flow, called from the Start button press (app is guaranteed
 * foregrounded — starting a foreground service from the background is the
 * classic Android 12+ failure). `sport` selects the distance filter, the
 * notification copy and the FGS colour.
 */
export async function startRecording(sport: RecorderSport): Promise<StartResult> {
  const noun = sport === 'bike' ? 'ride' : 'run'
  const fg = await Location.requestForegroundPermissionsAsync()
  if (!fg.granted) {
    return { ok: false, message: `Momentum needs location access to measure your ${noun}.` }
  }

  const bg = await Location.requestBackgroundPermissionsAsync()
  if (!bg.granted) {
    return {
      ok: false,
      message: `Choose “Allow all the time” in the location permission so the ${noun} keeps recording while the screen is off.`,
    }
  }

  if (Platform.OS === 'android' && Platform.Version >= 33) {
    // Non-fatal: without it the FGS notification is hidden, but tracking works.
    await PermissionsAndroid.request(
      PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS,
    ).catch(() => null)
  }

  // Start the store BEFORE the updates so the first GPS batch isn't discarded.
  useRunStore.getState().start(sport, todayLocalISO(), Date.now())
  await flushSnapshot()

  try {
    await Location.startLocationUpdatesAsync(LOCATION_TASK, {
      accuracy: Location.Accuracy.BestForNavigation,
      timeInterval: 1000,
      // With the screen off, hand fixes over in ~5 s batches: each delivery is
      // an Android job, and one per second risks being throttled.
      deferredUpdatesInterval: 5000,
      // Time-driven (not movement-driven) so batches keep arriving while
      // standing still — the jitter gate discards the noise, and the shade
      // notification's clock keeps ticking at a red light.
      distanceInterval: 0,
      foregroundService: {
        notificationTitle: `Momentum — recording ${noun}`,
        notificationBody: 'Distance and time are being measured.',
        notificationColor: sportColor[sport],
        killServiceOnDestroy: false,
      },
    })
  } catch (e) {
    useRunStore.getState().reset()
    return {
      ok: false,
      message: `Could not start GPS tracking. ${e instanceof Error ? e.message : ''}`.trim(),
    }
  }

  void maybeExplainBatterySettings()
  return { ok: true }
}

/** Back-compat wrapper for the run recorder. */
export function startRun(): Promise<StartResult> {
  return startRecording('run')
}

/** Pause leaves the GPS/foreground service running on purpose — restarting an
 *  FGS from the background is unreliable; the store ignores fixes taken while
 *  paused. */
export function pauseRun() {
  useRunStore.getState().pause(Date.now())
  const { distance, segments, sport } = useRunStore.getState()
  void updateRunNotification('paused', distance.totalM, activeElapsedMs(segments, Date.now()), sport)
}

export function resumeRun() {
  useRunStore.getState().resume(Date.now())
  const { distance, segments, sport } = useRunStore.getState()
  void updateRunNotification(
    'recording',
    distance.totalM,
    activeElapsedMs(segments, Date.now()),
    sport,
  )
}

/**
 * Re-post the shade notification with the current elapsed time. Used when the
 * app returns to the foreground: the notification is otherwise only refreshed
 * on GPS batches (timeInterval), so a freshly-woken screen would show a clock
 * up to one batch stale. Cheap and idempotent — no-op when not recording.
 */
export function refreshRunNotification() {
  const { status, distance, segments, sport } = useRunStore.getState()
  if (status !== 'recording' && status !== 'paused') return
  void updateRunNotification(
    status,
    distance.totalM,
    activeElapsedMs(segments, Date.now()),
    sport,
  )
}

/** How long Finish waits for GPS fixes that Android hasn't delivered yet. */
const DRAIN_TIMEOUT_MS = 3000

/** Resolves once a fix taken after `endedAt` has arrived (so nothing earlier
 *  is still in transit), or after the timeout. */
async function drainFixes(endedAt: number) {
  const deadline = Date.now() + DRAIN_TIMEOUT_MS
  while (Date.now() < deadline) {
    const { lastFixAt, clockOffsetMs } = useRunStore.getState().distance
    if (lastFixAt !== null && clockOffsetMs !== null && lastFixAt + clockOffsetMs >= endedAt) return
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
}

export async function finishRun() {
  // Close the segment first and stay 'paused' while late fixes land: a kill
  // here resurrects a paused run with its time intact, never a lost one.
  useRunStore.getState().pause(Date.now())
  await flushSnapshot()
  const { segments } = useRunStore.getState()
  await drainFixes(segments[segments.length - 1]?.endedAt ?? 0)

  useRunStore.getState().finish(Date.now())
  // Make sure 'finished' is on disk before anything else can kill the app.
  await flushSnapshot()
  await stopTracking()
  await dismissRunNotification()
}

export async function stopTracking() {
  const started = await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK).catch(() => false)
  if (started) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK).catch(() => {})
  }
}

/**
 * Launch reconciliation: restore a live run from the snapshot, and kill an
 * orphaned location task (task running but nothing to record into).
 */
export async function reconcileOnLaunch() {
  await useRunStore.getState().ensureHydrated()
  const { status } = useRunStore.getState()
  if (status === 'idle' || status === 'finished') {
    await stopTracking()
    await dismissRunNotification()
  }
  const { trackKey } = useRunStore.getState()
  const pending = await listPending()
  void pruneTracks([trackKey, ...pending.map((r) => r.trackKey)])
}

async function maybeExplainBatterySettings() {
  if (Platform.OS !== 'android') return
  try {
    const shown = await AsyncStorage.getItem(BATTERY_PROMPT_KEY)
    if (shown) return
    await AsyncStorage.setItem(BATTERY_PROMPT_KEY, '1')
    Alert.alert(
      'One-time setup',
      'Some phones kill background apps aggressively. In Settings → Apps → Momentum → Battery, choose “Unrestricted” so a run in progress is never killed.',
    )
  } catch {
    // cosmetic only
  }
}
