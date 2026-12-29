"use client";

import Link from "next/link";
import type { ReactNode, Ref } from "react";
import type { ReadinessView } from "@/lib/jobReady/readiness";
import { buildTopicsHref } from "@/lib/topics/mode";
import type { SourceStatus } from "./useHomeData";
import type { TrendPoint } from "@/lib/interview/progress";
import JobReadyVerdict from "../JobReadyVerdict";

interface Props {
  status: SourceStatus;
  data: ReadinessView;
  onRetry: () => void;
  /** Whether the mock interview page is available (shows the practise CTA). */
  interviewEnabled: boolean;
  /** CV topics created (from the generation plan), shown in the intro line. */
  topicsCount: number;
  /** The "Replace CV" file control owned by the card. */
  replaceControl: ReactNode;
  errorLine?: ReactNode;
  /** Interview trend for the "Job ready check"; omitted when the verdict flag is off. */
  verdict?: { status: SourceStatus; trend: TrendPoint[]; reload: () => void };
  /** "Share my report card" control; only passed when the verdict is "ready". */
  shareControl?: ReactNode;
  /** Lets the card move focus to the heading after Retry. */
  headingRef?: Ref<HTMLHeadingElement>;
}

export const PREPARING_SUMMARY = "Preparing your readiness summary...";

const sectionCls =
  "rounded-2xl border border-slate-800 bg-slate-900 px-3.5 sm:px-5 py-3 sm:py-4 flex flex-col gap-3";
const tileCls = "rounded-xl bg-slate-800 px-3 py-2.5 flex flex-col gap-0.5";
const linkCls =
  "text-[13px] font-medium text-indigo-300 hover:text-indigo-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";
const ctaCls =
  "inline-flex items-center justify-center min-h-11 rounded-lg bg-indigo-500 px-4 text-sm font-medium text-white hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300";

/** The home card's "done" state when the readiness summary flag is on. */
export default function ReadinessSummary({
  status,
  data,
  onRetry,
  interviewEnabled,
  topicsCount,
  replaceControl,
  errorLine,
  verdict,
  shareControl,
  headingRef,
}: Props) {
  const heading = (
    <h2
      id="job-ready-title"
      ref={headingRef}
      tabIndex={-1}
      className="text-[15px] sm:text-base font-semibold text-slate-50 focus:outline-none"
    >
      How job-ready am I?
    </h2>
  );

  if (status === "idle" || status === "loading") {
    return (
      <section aria-labelledby="job-ready-title" aria-busy="true" className={sectionCls}>
        {heading}
        <p className="text-sm text-slate-200">{PREPARING_SUMMARY}</p>
        <div data-testid="readiness-skeleton" className="space-y-3 animate-pulse motion-reduce:animate-none">
          <div className="h-12 rounded-lg bg-slate-800" />
          <div className="h-4 w-2/3 rounded bg-slate-800" />
        </div>
      </section>
    );
  }

  const footer = (
    <div className="flex flex-wrap items-center gap-3">
      {interviewEnabled && (
        <Link href="/mock-interview" className={ctaCls}>
          Practise in a mock interview
        </Link>
      )}
      <Link href="/topics" className={`${linkCls} inline-flex items-center min-h-11 sm:min-h-0`}>
        Open topics
      </Link>
      {shareControl}
      {replaceControl}
    </div>
  );

  if (status === "error") {
    return (
      <section aria-labelledby="job-ready-title" className={sectionCls}>
        {heading}
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-300">
          <span>Couldn&apos;t load your readiness summary.</span>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 rounded-lg border border-indigo-400 px-3 text-xs font-medium text-indigo-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            Retry
          </button>
        </div>
        {errorLine}
        {footer}
      </section>
    );
  }

  const { totalCvTopics, coveredCount, weakCount, averageScore, nextToRevise, hasInterviewData } = data;

  return (
    <section aria-labelledby="job-ready-title" className={sectionCls}>
      {heading}
      <p className="text-sm text-slate-200">
        {topicsCount} {topicsCount === 1 ? "topic" : "topics"} in From my CV.
      </p>

      {verdict && (
        <JobReadyVerdict
          status={verdict.status === "ready" ? "ready" : verdict.status === "error" ? "error" : "loading"}
          trend={verdict.trend}
          onRetry={verdict.reload}
          headingLevel="h3"
          id="home-verdict"
        />
      )}

      {hasInterviewData ? (
        <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className={tileCls}>
            <dt className="text-xs text-slate-300">Covered</dt>
            <dd className="text-lg font-bold tabular-nums text-slate-50">
              {coveredCount} of {totalCvTopics}
            </dd>
          </div>
          <div className={tileCls}>
            <dt className="text-xs text-slate-300">Average</dt>
            <dd className="text-lg font-bold tabular-nums text-slate-50">
              {averageScore !== null ? `${averageScore.toFixed(1)} / 10` : "No interviews yet"}
            </dd>
          </div>
          <div className={tileCls}>
            <dt className="text-xs text-slate-300">Below target</dt>
            <dd className="text-lg font-bold tabular-nums text-slate-50">{weakCount}</dd>
          </div>
        </dl>
      ) : (
        <p className="text-sm text-slate-200">
          Complete a mock interview to see your readiness. 0 of {totalCvTopics} topics covered.
        </p>
      )}

      {nextToRevise.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-300">Revise next</h3>
          <ul className="flex flex-col gap-1.5">
            {nextToRevise.map((t) => (
              <li key={t.topicId}>
                <Link
                  href={buildTopicsHref({ mode: "view", topicId: t.topicId })}
                  className="flex min-h-11 items-center justify-between gap-3 rounded-lg bg-slate-800 px-3 text-sm text-slate-100 hover:bg-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                >
                  <span className="min-w-0 truncate">{t.title}</span>
                  <span className="shrink-0 text-xs text-amber-200 tabular-nums">
                    {t.reason === "weak" && t.averageScore !== null
                      ? `Needs work · ${t.averageScore.toFixed(1)}`
                      : "Not practised yet"}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {errorLine}
      {footer}
    </section>
  );
}
