/**
 * Header call-to-action that downloads the Momentum Android app.
 *
 * The APK is served straight from this site (`public/downloads/momentum.apk`)
 * rather than linked to an EAS artifact URL — EAS build artifacts expire and
 * then 404. It is a `preview`-profile build, so it still receives EAS Update
 * (OTA) pushes on the `preview` channel; see `public/downloads/README.md` for
 * how to refresh it.
 */
export const APK_URL = '/downloads/momentum.apk'

export function GetAppButton() {
  return (
    <a
      href={APK_URL}
      download="Momentum.apk"
      title="Download the Momentum Android app (APK)"
      className="inline-flex h-9 items-center gap-2 rounded-lg border border-line bg-panel px-3 text-sm font-semibold text-ink transition-colors duration-200 ease-out hover:border-ink-faint hover:bg-panel-2 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
    >
      <DownloadIcon />
      <span className="hidden sm:inline">Get the mobile app</span>
      <span className="sr-only sm:hidden">Get the mobile app</span>
    </a>
  )
}

function DownloadIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="size-4 shrink-0 text-accent"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {/* phone outline + download arrow into it */}
      <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <path d="M12 7v7" />
      <path d="m9 11.5 3 3 3-3" />
      <path d="M10.5 18.5h3" />
    </svg>
  )
}
