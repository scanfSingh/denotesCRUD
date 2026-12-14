"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import Link from "next/link";
import { getWhatsNew, markAnnouncementsRead, setFeatureEmailsPreference } from "@/app/announcements-actions";
import { LABEL_TEXT, formatBadge, formatShortDate } from "@/lib/announcements/format";
import type { Announcement } from "@/types/announcements";

type WhatsNewData = Awaited<ReturnType<typeof getWhatsNew>>;

// Navigation renders a bell in both the desktop and mobile clusters; their
// mount fetches share one in-flight request so the page calls getWhatsNew once.
let inflight: Promise<WhatsNewData> | null = null;
function getWhatsNewShared(): Promise<WhatsNewData> {
  if (!inflight) {
    inflight = getWhatsNew().finally(() => {
      inflight = null;
    });
  }
  return inflight;
}

/** Bell with unread badge and the "What's new" panel. The parent decides when to render it (session and flags). */
export default function WhatsNew() {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Announcement[]>([]);
  const [unread, setUnread] = useState(0);
  const [featureEmails, setFeatureEmails] = useState(true);
  const [prefError, setPrefError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const panelId = useId();
  const checkboxId = useId();

  const load = useCallback(async (shared = false) => {
    try {
      const data = await (shared ? getWhatsNewShared() : getWhatsNew());
      setItems(data.items);
      setUnread(data.unreadCount);
      setFeatureEmails(data.featureEmails);
    } catch {
      // Keep whatever is shown; the bell is non-essential.
    }
  }, []);

  useEffect(() => {
    void load(true);
  }, [load]);

  const close = useCallback(() => {
    setOpen(false);
    buttonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    headingRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
    };
    const onDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
    };
  }, [open, close]);

  const toggle = () => {
    if (open) {
      close();
      return;
    }
    setOpen(true);
    void load();
  };

  const markAll = async () => {
    const res = await markAnnouncementsRead();
    if (res.success) {
      setUnread(0);
      setItems((prev) => prev.map((i) => ({ ...i, unread: false })));
    }
  };

  const onFeatureEmails = async (next: boolean) => {
    setPrefError(null);
    setFeatureEmails(next);
    let ok = false;
    try {
      ok = (await setFeatureEmailsPreference(next)).success;
    } catch {
      ok = false;
    }
    if (!ok) {
      setFeatureEmails(!next);
      setPrefError("Could not save your preference. Please try again.");
    }
  };

  const badge = formatBadge(unread);

  return (
    <div ref={rootRef} className="relative">
      <button
        ref={buttonRef}
        type="button"
        onClick={toggle}
        aria-label={`What's new, ${unread} unread`}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? panelId : undefined}
        className="relative inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-700 dark:text-gray-300 mono:text-black hover:bg-gray-100 dark:hover:bg-gray-800 mono:hover:bg-gray-200 transition-colors"
      >
        <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
          <path
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth={2}
            d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 10-12 0v3.2a2 2 0 01-.6 1.4L4 17h5m6 0a3 3 0 11-6 0m6 0H9"
          />
        </svg>
        {badge && (
          <span
            aria-hidden="true"
            className="absolute right-0.5 top-0.5 min-w-5 rounded-md bg-red-600 mono:bg-black px-1 text-center text-xs font-bold leading-5 text-white"
          >
            {badge}
          </span>
        )}
      </button>

      {open && (
        <div
          id={panelId}
          role="dialog"
          aria-label="What's new"
          className="fixed inset-x-0 top-16 z-50 max-h-[calc(100vh-5rem)] overflow-y-auto border border-gray-200 bg-white text-gray-900 shadow-2xl dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100 mono:border-black mono:bg-white mono:text-black md:absolute md:inset-x-auto md:right-0 md:top-full md:mt-2 md:w-96 md:rounded-xl"
        >
          <div className="flex items-center justify-between gap-2 border-b border-gray-200 px-4 py-2 dark:border-gray-700 mono:border-black">
            <h2 ref={headingRef} tabIndex={-1} className="text-base font-bold outline-none">
              What&apos;s new
            </h2>
            <button
              type="button"
              onClick={markAll}
              disabled={unread === 0}
              className="min-h-11 rounded-lg px-2 text-sm font-medium text-indigo-700 hover:bg-gray-100 disabled:opacity-50 dark:text-indigo-300 dark:hover:bg-gray-700 mono:text-black mono:underline mono:hover:bg-gray-200"
            >
              Mark all as read
            </button>
          </div>

          {items.length === 0 ? (
            <p className="px-4 py-6 text-sm text-gray-600 dark:text-gray-400 mono:text-black">Nothing new yet.</p>
          ) : (
            <ul className="divide-y divide-gray-100 dark:divide-gray-700 mono:divide-black">
              {items.map((item) => (
                <li key={item.id} className="px-4 py-3">
                  <div className="flex items-center gap-2 text-xs text-gray-600 dark:text-gray-400 mono:text-black">
                    {item.unread && (
                      <span className="inline-flex items-center">
                        <span aria-hidden="true" className="inline-block h-2 w-2 bg-indigo-600 mono:bg-black" />
                        <span className="sr-only">Unread</span>
                      </span>
                    )}
                    <span className="border border-current px-1.5 py-0.5 font-semibold uppercase">
                      {LABEL_TEXT[item.label]}
                    </span>
                    <span>{formatShortDate(item.publishedAt)}</span>
                  </div>
                  <h3 className="mt-1 text-sm font-semibold">{item.title}</h3>
                  <p className="mt-1 text-sm text-gray-700 dark:text-gray-300 mono:text-black">{item.summary}</p>
                  {item.link && (
                    <Link
                      href={item.link}
                      onClick={() => {
                        setOpen(false);
                        void markAll();
                      }}
                      className="mt-2 inline-flex min-h-11 items-center text-sm font-medium text-indigo-700 underline dark:text-indigo-300 mono:text-black"
                    >
                      {item.linkText || "Try it"}
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          )}

          <div className="border-t border-gray-200 px-4 py-2 dark:border-gray-700 mono:border-black">
            <label htmlFor={checkboxId} className="flex min-h-11 items-center gap-2 text-sm">
              <input
                id={checkboxId}
                type="checkbox"
                checked={featureEmails}
                onChange={(e) => void onFeatureEmails(e.target.checked)}
                className="h-4 w-4"
              />
              Email me about new features
            </label>
            {prefError && (
              <p role="alert" className="pb-1 text-sm text-red-700 dark:text-red-400 mono:text-black">
                {prefError}
              </p>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
