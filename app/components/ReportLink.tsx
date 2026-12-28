"use client";

import { DownloadIcon, ResponsiveLabel } from "./DownloadButton";

/** Opens a print view in a new tab. `shortLabel` is shown on phones; `label` stays the accessible name. */
export default function ReportLink({
  href,
  label = "Download PDF",
  shortLabel,
}: {
  href: string;
  label?: string;
  shortLabel?: string;
}) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      aria-label={shortLabel ? label : undefined}
      // Some links sit inside clickable rows.
      onClick={(e) => e.stopPropagation()}
      className="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-indigo-500 bg-indigo-50 dark:bg-indigo-950 mono:bg-white px-3 py-1.5 text-sm font-semibold text-indigo-700 dark:text-indigo-200 mono:text-black hover:bg-indigo-100 dark:hover:bg-indigo-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 md:min-h-0"
    >
      <DownloadIcon />
      <ResponsiveLabel label={label} shortLabel={shortLabel} />
    </a>
  );
}
