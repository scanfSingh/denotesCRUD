"use client";

import Link from "next/link";
import { useFeatureFlags } from "../FeatureFlagsProvider";
import { avatarColor, formatRelativeTime, getInitials, sharedSummary } from "@/lib/home/summary";
import type { SharedTopic } from "@/app/actions";
import { buildTopicsHref } from "@/lib/topics/mode";
import type { SourceStatus } from "./useHomeData";

interface Props {
  shared: { status: SourceStatus; data: SharedTopic[] };
  onRetry: () => void;
}

const linkCls =
  "text-[13px] font-medium text-indigo-300 hover:text-indigo-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";

export default function SharedWithYou({ shared, onRetry }: Props) {
  const flags = useFeatureFlags();
  if (!flags.social?.sharedTopics) return null;
  const now = new Date();
  const cards = shared.status === "ready" ? sharedSummary(shared.data).cards.slice(0, 3) : [];

  return (
    <section aria-labelledby="home-shared" className="flex flex-col gap-3">
      <div className="flex items-center min-h-11 sm:min-h-0">
        <h2 id="home-shared" className="text-[15px] sm:text-base font-semibold text-slate-50">
          Shared with you
        </h2>
        {cards.length > 0 && (
          <Link href={buildTopicsHref({ mode: "view", shared: true })} className={`ml-auto ${linkCls}`}>
            View all
          </Link>
        )}
      </div>

      {shared.status === "loading" && (
        <div aria-busy="true" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {[0, 1, 2].map((i) => (
            <div
              key={i}
              data-testid="shared-skeleton"
              className="p-4 rounded-[14px] border border-slate-800 bg-slate-900 animate-pulse motion-reduce:animate-none"
            >
              <div className="h-5 w-24 rounded bg-white/[0.06] mb-3" />
              <div className="h-4 w-full rounded bg-white/[0.06] mb-2" />
              <div className="h-4 w-2/3 rounded bg-white/[0.06] mb-4" />
              <div className="h-3 w-16 rounded bg-white/[0.06]" />
            </div>
          ))}
          <span className="sr-only">Loading shared topics</span>
        </div>
      )}

      {shared.status === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 rounded-[14px] border border-slate-800 bg-slate-900 px-4 py-4 text-sm text-red-300">
          <span>Couldn&apos;t load shared topics.</span>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 rounded-lg border border-indigo-400/40 px-3 text-xs font-medium text-indigo-200 hover:bg-indigo-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            Retry
          </button>
        </div>
      )}

      {shared.status === "ready" && cards.length === 0 && (
        <div className="text-center py-10 px-6 rounded-[14px] border border-slate-800 bg-slate-900">
          <h3 className="text-base font-semibold text-slate-50 mb-2">No shared topics yet</h3>
          <p className="text-sm text-slate-300 max-w-sm mx-auto mb-5">
            When friends share topics with you, they’ll show up here.
          </p>
          <Link
            href="/friends"
            className="inline-flex items-center gap-2 min-h-11 px-5 rounded-xl bg-indigo-600 hover:bg-indigo-500 border border-white/20 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            Find friends
          </Link>
        </div>
      )}

      {shared.status === "ready" && cards.length > 0 && (
        <ul className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {cards.map((c) => (
            <li key={c.id} className="flex">
              <Link
                href={buildTopicsHref({ mode: "view", shared: true, topicId: c.id })}
                className="flex w-full flex-col gap-2.5 p-4 rounded-[14px] border border-slate-800 bg-slate-900 text-slate-50 transition-colors hover:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              >
                <span className="text-[15px] font-semibold line-clamp-1">{c.title}</span>
                {c.excerpt ? (
                  <span className="text-[13px] leading-relaxed text-slate-400 line-clamp-2">{c.excerpt}</span>
                ) : (
                  <span className="text-[13px] italic text-slate-400">No description</span>
                )}
                <span className="mt-auto flex items-center gap-2 text-xs text-slate-300">
                  <span
                    aria-hidden="true"
                    className={`w-[22px] h-[22px] rounded-full text-[10px] font-semibold flex items-center justify-center shrink-0 ${avatarColor(c.sharerName)}`}
                  >
                    {getInitials(c.sharerName)}
                  </span>
                  <span className="truncate">
                    {c.sharerName}
                    {c.at ? ` · ${formatRelativeTime(c.at, now)}` : ""}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
