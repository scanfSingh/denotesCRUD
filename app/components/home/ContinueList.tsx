"use client";

import Link from "next/link";
import { useFeatureFlags } from "../FeatureFlagsProvider";
import { formatRelativeTime, recentTopics } from "@/lib/home/summary";
import { buildTopicsHref } from "@/lib/topics/mode";
import type { Subject, Topic } from "@/app/actions";
import type { SourceStatus } from "./useHomeData";

interface Props {
  topics: { status: SourceStatus; data: Topic[] };
  subjects: { status: SourceStatus; data: Subject[] };
  onRetry: () => void;
}

const linkCls =
  "text-[13px] font-medium text-indigo-300 hover:text-indigo-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";
const rowCls =
  "flex items-center gap-3.5 min-h-14 px-3.5 sm:px-5 py-3 text-slate-50 hover:bg-white/[0.03] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400";

export default function ContinueList({ topics, subjects, onRetry }: Props) {
  const flags = useFeatureFlags();
  if (!flags.topics?.enabled) return null;
  const viewPage = Boolean(flags.topics?.viewPage);
  const now = new Date();

  const items = topics.status === "ready" ? recentTopics(topics.data, subjects.data) : [];

  return (
    <section
      aria-labelledby="home-continue"
      className="rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden"
    >
      <div className="flex items-center px-3.5 sm:px-5 py-3 sm:py-4 border-b border-slate-800">
        <h2 id="home-continue" className="text-[15px] sm:text-base font-semibold text-slate-50">
          Continue where you left off
        </h2>
        <Link href="/topics" className={`ml-auto ${linkCls}`}>
          All topics
        </Link>
      </div>

      {topics.status === "loading" && (
        <div data-testid="continue-skeleton" aria-busy="true" className="divide-y divide-slate-800">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3.5 min-h-14 px-5 py-3 animate-pulse motion-reduce:animate-none">
              <span className="w-2.5 h-2.5 rounded bg-white/[0.08]" />
              <span className="h-4 flex-1 rounded bg-white/[0.06]" />
              <span className="h-3 w-12 rounded bg-white/[0.06]" />
            </div>
          ))}
          <span className="sr-only">Loading recent topics</span>
        </div>
      )}

      {topics.status === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 px-5 py-4 text-sm text-red-300">
          <span>Couldn&apos;t load your topics.</span>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 rounded-lg border border-indigo-400/40 px-3 text-xs font-medium text-indigo-200 hover:bg-indigo-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            Retry
          </button>
        </div>
      )}

      {topics.status === "ready" && items.length === 0 && (
        <div className="px-5 py-8 text-center">
          <p className="text-sm text-slate-300 mb-3">No topics yet.</p>
          <Link
            href="/topics?action=new"
            className="inline-flex items-center min-h-11 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 border border-white/20 text-sm font-semibold text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            Create your first topic
          </Link>
        </div>
      )}

      {topics.status === "ready" && items.length > 0 && (
        <ul className="divide-y divide-slate-800">
          {items.map((t) => (
            <li key={t.id}>
              <Link
                href={buildTopicsHref(viewPage ? { mode: "view", topicId: t.id } : { topicId: t.id })}
                className={rowCls}
              >
                <span
                  aria-hidden="true"
                  className="w-2.5 h-2.5 rounded-[3px] shrink-0"
                  style={{ backgroundColor: t.subjectColor ?? "#64748B" }}
                />
                <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="text-[15px] font-medium truncate">{t.title}</span>
                  <span className="text-xs text-slate-400 truncate">{t.subjectName ?? "No subject"}</span>
                </span>
                <span className="text-xs text-slate-400 shrink-0">{formatRelativeTime(t.at, now)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
