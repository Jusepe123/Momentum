# Momentum Mobile — Android run recorder

Records runs (GPS distance + time, screen off included) and uploads each one
as an ordinary Momentum session (`sessions` + `cardio_details`) with one tap.
Same Supabase project and account as the web app — the dashboard picks runs up
with no web changes.

## Install on your phone

Builds come from EAS (`eas build:list` or https://expo.dev/accounts/jose_cisternas/projects/momentum-mobile/builds):

- **preview** profile → standalone APK. Download the `.apk` on the phone,
  open it, allow "install unknown apps". This is the one to actually run with.
- **development** profile → dev-client APK for development: needs
  `npx expo start` on the PC and both devices on the same network.

## First run checklist (on the phone)

1. Sign in with your Momentum email/password.
2. Tap **Start run** → grant location → on the follow-up screen choose
   **"Allow all the time"** (background recording needs it) → allow
   notifications (Android 13+).
3. One-time: Settings → Apps → Momentum → Battery → **Unrestricted**
   (the app prompts you once about this).
4. Check the teal "Momentum — recording run" notification appears; lock the
   phone, pocket it, walk 10 min — distance must keep accumulating.
5. Finish → pick an effort → Upload → the run appears on the web dashboard
   with today's date.

Worth testing once: force-stop the app mid-run and reopen it — the run
resurrects from its snapshot. And finish a run in airplane mode — it lands in
the pending queue; "Upload saved runs" appears on the start screen.

## Field calibration

Run a route of known length. If the recorded distance is off by more than
~3%, read that run's row in `session_tracks` before touching any threshold.
`stats` says where metres went:

| Counter | High value means |
|---|---|
| `startDelayMs` | Started before the GPS was ready |
| `maxGapMs` | Android stopped delivering fixes (check Battery → Unrestricted) |
| `weak` | Poor signal: fixes worse than 25 m were dropped |
| `jumps` | Bad fixes that were caught and skipped |
| `stale` | Android re-delivered old fixes (harmless, ignored) |

`raw` holds every fix, rejected ones included, so the run can be replayed.
Thresholds live in `RUN_FILTER` / `BIKE_FILTER` in `src/lib/geo/distance.ts`;
tests pin the *semantics*. Tuning is JS-only: ship it with `eas update`.

## Development

```bash
npm install
npm run typecheck   # tsc --noEmit
npm test            # vitest (pure geo/format modules run in Node)
npx expo start      # dev server for the dev-client build / Expo Go*
```

*Expo Go can exercise sign-in and foreground tracking, but background GPS
requires a dev build — that's an OS-level restriction, not a config flag.

`.env` holds `EXPO_PUBLIC_SUPABASE_URL` / `EXPO_PUBLIC_SUPABASE_ANON_KEY`
(git-ignored; same values as the web `.env.local`). It only serves **local**
`expo start` — it is no longer the source for builds or OTA updates.

Cloud builds and updates read the same two vars from the EAS project
environments (`development` / `preview` / `production`), created with
`eas env:create` and wired via `"environment"` on each `eas.json` build
profile. Visibility is `plaintext` on purpose: `eas update` bundles
*locally*, so the CLI has to read the values back — a `secret` variable is
never readable off EAS's build servers and would silently produce a bundle
with an undefined Supabase URL. `EXPO_PUBLIC_*` vars are inlined into the
JS bundle and shipped to every device anyway, so they are not secrets.

Always publish with the environment named explicitly:

```bash
npx eas-cli update --branch preview --environment preview --message "..."
npx eas-cli env:list --environment preview   # inspect what's set
```

**Gotcha (cost a confusing debug loop):** Metro's transform cache keys on
source, not on env — changing an `EXPO_PUBLIC_*` value and re-exporting
silently reuses the *previously inlined* value and even reproduces the same
bundle hash. Pass `--clear-cache` to `eas update` whenever env values may
have changed, and verify what actually shipped by grepping the emitted
bundle: `grep -c '<your-project-ref>' dist/_expo/static/js/android/*.hbc`.

## Architecture notes (the invariants)

- `index.ts` imports `src/tracking/locationTask.ts` **first** so the
  background task exists in headless launches.
- The run's calendar date is captured at **start** (`todayLocalISO()`), never
  at upload — a retried upload the next morning must not shift the ACWR bucket.
- Upload is idempotent: `sessions.id` is a client UUID minted at finish and
  kept in the persisted snapshot; retries treat unique violations as success.
- Pause never stops the foreground service (Android 12+ can't reliably
  restart it from the background); fixes taken while paused are ignored.
- A fix counts by when it was **taken**, not when it arrived: Android delivers
  late with the screen off. Finish therefore waits up to 3 s for late fixes.
  GPS and phone clocks may differ; `foldFixes` estimates the offset.
- One impossible jump never moves the anchor; the next fix decides who was right.
- Raw tracks live in their own AsyncStorage chunks (`run_track:*`), never in
  `run_snapshot`, and are deleted only after upload or discard.
- Upload order is session → cardio details → track. A failed track keeps the
  session and leaves the run queued. Migration 0007 must be applied before
  shipping this version, or runs stay queued.
- Never write `unified_load` — DB-generated column.
