"use client";

import { DownloadIcon } from "./DownloadButton";

/** Opens a print view in a new tab. */
export default function ReportLink({ href, label = "Download PDF" }: { href: string; label?: string }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener"
      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-500 bg-indigo-50 dark:bg-indigo-950 mono:bg-white px-3 py-1.5 text-sm font-semibold text-indigo-700 dark:text-indigo-200 mono:text-black hover:bg-indigo-100 dark:hover:bg-indigo-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
    >
      <DownloadIcon />
      {label}
    </a>
  );
}
