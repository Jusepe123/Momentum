# `momentum.apk` — the file behind "Get the mobile app"

The header button (`src/components/GetAppButton.tsx`) links to
`/downloads/momentum.apk`, served as a static asset by Amplify Hosting.

**Why not link to EAS?** EAS build artifacts expire (the URL 404s ~30 days
after the build), which silently breaks the button. Self-hosting the file keeps
the link permanent.

**OTA still works.** This must be a **`preview`-profile** build: that profile
pins `channel: "preview"` (`mobile/eas.json`), and `runtimeVersion` uses the
`appVersion` policy, so an APK downloaded from here receives
`eas update --branch preview` pushes exactly like one downloaded from EAS.
A `development`-profile APK would be on the wrong channel — don't ship that one.

## Refreshing it after a native change

```bash
cd mobile
npx eas-cli build -p android --profile preview      # ~10 min
npx eas-cli build:list -p android --limit 1 --json  # copy applicationArchiveUrl
curl -L -o ../public/downloads/momentum.apk "<applicationArchiveUrl>"
```

Then commit the APK (`.gitignore` ignores `*.apk` everywhere except this
directory) and redeploy the web app. Pure-JS mobile changes need **no** new
APK — `npx eas-cli update --branch preview --environment preview` reaches
installed builds instead.

## Build guard

`npm run build` runs `scripts/check-apk.mjs` first and **fails** if this APK is
missing, under 5 MB, or not a real ZIP archive — the three ways the button ends
up serving `index.html` and phones report "error al analizar el paquete".
To deploy anyway with a knowingly broken button:
`ALLOW_MISSING_APK=1 npm run build`.

## Amplify gotcha

Amplify's default SPA rewrite (`</^[^.]+$|\.(?!(css|gif|ico|jpg|js|png|txt|svg|woff|ttf|map|json)$)([^.]+$)/> → /index.html`)
rewrites unknown extensions to `index.html`, which would serve HTML for the
`.apk` request. `apk` must be in that excluded extension list in the app's
**Rewrites and redirects** settings.
