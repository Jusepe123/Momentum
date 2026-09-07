/**
 * Build guard for the "Get the mobile app" button.
 *
 * The button links to a static file. When that file is missing, the SPA
 * fallback answers with `index.html` — so the phone downloads an 833-byte HTML
 * page named Momentum.apk and Android reports "error al analizar el paquete".
 * That failure is invisible from the web app's side, so it is caught here at
 * build time instead of on someone's phone.
 *
 * Checks, in order: the file exists, it is plausibly an APK (size), and it
 * really is a ZIP archive (APKs are ZIPs — magic bytes `PK\x03\x04`), which is
 * what rules out an HTML page renamed to .apk.
 *
 * Escape hatch: `ALLOW_MISSING_APK=1 npm run build` downgrades this to a loud
 * warning, so the site stays deployable while no APK exists (e.g. EAS build
 * quota exhausted). The download button will be broken in that deploy.
 */
import { closeSync, openSync, readSync, statSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join, relative } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const APK = join(root, 'public', 'downloads', 'momentum.apk')
const MIN_BYTES = 5 * 1024 * 1024 // a real Expo release APK is tens of MB
const ZIP_MAGIC = Buffer.from([0x50, 0x4b, 0x03, 0x04]) // "PK\x03\x04"

function fail(reason, detail) {
  const message = [
    `APK guard: ${reason}`,
    `  expected: ${relative(root, APK)}`,
    detail && `  ${detail}`,
    '',
    '  The "Get the mobile app" button links to this file. Without it the server',
    '  serves index.html for the .apk request and phones reject the download.',
    '',
    '  Fix: build and drop in the APK (see public/downloads/README.md):',
    '    cd mobile && npx eas-cli build -p android --profile preview',
    '',
    '  Or deploy anyway with a knowingly broken button:',
    '    ALLOW_MISSING_APK=1 npm run build',
  ]
    .filter((line) => typeof line === 'string') // keeps the '' spacers, drops an absent detail
    .join('\n')

  if (process.env.ALLOW_MISSING_APK === '1') {
    console.warn(`\n⚠ ${message}\n`)
    process.exit(0)
  }
  console.error(`\n✖ ${message}\n`)
  process.exit(1)
}

let stats
try {
  stats = statSync(APK)
} catch {
  fail('the mobile APK is missing.')
}

if (!stats.isFile()) fail('the APK path is not a file.')

if (stats.size < MIN_BYTES) {
  fail(
    'the APK is too small to be a real build.',
    `found ${stats.size} bytes, expected at least ${MIN_BYTES} — an HTML error page or a truncated download looks like this.`,
  )
}

// read only the first 4 bytes — the file is tens of MB
const head = Buffer.alloc(4)
const fd = openSync(APK, 'r')
try {
  readSync(fd, head, 0, 4, 0)
} finally {
  closeSync(fd)
}

if (!head.equals(ZIP_MAGIC)) {
  fail(
    'the file is not an APK.',
    `expected a ZIP archive starting with PK\\x03\\x04, found bytes ${[...head].map((b) => b.toString(16).padStart(2, '0')).join(' ')}.`,
  )
}

console.log(`APK guard: ok — ${relative(root, APK)} (${(stats.size / 1024 / 1024).toFixed(1)} MB)`)
