import { useEffect, useState } from 'react'
import * as Location from 'expo-location'

/** 'off' = no permission yet or GPS unavailable: nothing useful to show. */
export type GpsWarmup =
  | { state: 'off' }
  | { state: 'searching' }
  | { state: 'ready'; accuracyM: number }

const READY_ACCURACY_M = 20
/** No fix for this long means the last one no longer says anything. */
const STALE_MS = 10000

/**
 * Wakes the GPS while the recorder is idle, so the first metres of a run
 * aren't lost waiting for a fix. Never asks for permission: that happens on
 * Start. Keeps running until `active` turns false, i.e. until recording has
 * begun, so the GPS never goes cold in between.
 */
export function useGpsWarmup(active: boolean): GpsWarmup {
  const [gps, setGps] = useState<GpsWarmup>({ state: 'off' })

  useEffect(() => {
    if (!active) return
    let cancelled = false
    let watch: Location.LocationSubscription | null = null
    let staleTimer: ReturnType<typeof setTimeout> | undefined

    async function begin() {
      const { granted } = await Location.getForegroundPermissionsAsync()
      if (!granted || cancelled) return
      setGps({ state: 'searching' })
      const sub = await Location.watchPositionAsync(
        { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 1000, distanceInterval: 0 },
        ({ coords }) => {
          if (cancelled) return
          clearTimeout(staleTimer)
          staleTimer = setTimeout(() => setGps({ state: 'searching' }), STALE_MS)
          const { accuracy } = coords
          setGps(
            accuracy !== null && accuracy <= READY_ACCURACY_M
              ? { state: 'ready', accuracyM: accuracy }
              : { state: 'searching' },
          )
        },
      )
      if (cancelled) sub.remove()
      else watch = sub
    }

    begin().catch(() => {
      if (!cancelled) setGps({ state: 'off' })
    })
    return () => {
      cancelled = true
      clearTimeout(staleTimer)
      watch?.remove()
      setGps({ state: 'off' })
    }
  }, [active])

  return gps
}
