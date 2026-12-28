"use client";

import { useState, type MouseEvent } from "react";

const STYLE =
  "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border border-indigo-500 bg-indigo-50 dark:bg-indigo-950 mono:bg-white px-3 py-1.5 text-sm font-semibold text-indigo-700 dark:text-indigo-200 mono:text-black hover:bg-indigo-100 dark:hover:bg-indigo-900 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 md:min-h-0";

export function DownloadIcon() {
  return (
    <svg aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
      <path d="M12 3v12m0 0l-4-4m4 4l4-4M4 21h16" />
    </svg>
  );
}

/** The short label replaces the full one below the `md` breakpoint. */
export function ResponsiveLabel({ label, shortLabel }: { label: string; shortLabel?: string }) {
  if (!shortLabel) return <>{label}</>;
  return (
    <>
      <span className="md:hidden">{shortLabel}</span>
      <span className="hidden md:inline">{label}</span>
    </>
  );
}

function fileName(res: Response): string {
  const header = res.headers.get("Content-Disposition") ?? "";
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header)?.[1];
  if (utf8) return decodeURIComponent(utf8);
  return /filename="([^"]*)"/i.exec(header)?.[1] || "download";
}

/** Fetches an export and saves it. `shortLabel` is shown on phones; `label` stays the accessible name. */
export default function DownloadButton({
  url,
  label = "Download",
  shortLabel,
}: {
  url: string;
  label?: string;
  shortLabel?: string;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const download = async (e: MouseEvent) => {
    // Some buttons sit inside clickable rows.
    e.stopPropagation();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(url);
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        setError(body?.error || "The download failed. Please try again.");
        return;
      }
      // Rejects if the stream breaks off, so a partial file is never saved.
      const href = URL.createObjectURL(await res.blob());
      const link = document.createElement("a");
      link.href = href;
      link.download = fileName(res);
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(href);
    } catch {
      setError("The download failed. Please try again.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <span className="inline-flex flex-col items-start gap-1">
      <button
        type="button"
        onClick={download}
        disabled={busy}
        aria-label={shortLabel && !busy ? label : undefined}
        className={STYLE}
      >
        <DownloadIcon />
        {busy ? "Preparing..." : <ResponsiveLabel label={label} shortLabel={shortLabel} />}
      </button>
      {error && (
        <span role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </span>
      )}
    </span>
  );
}
