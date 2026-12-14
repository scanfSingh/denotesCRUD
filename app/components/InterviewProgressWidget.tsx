"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getMyInterviewProgress } from "../interview-progress-actions";
import { getMyLearningPlan } from "../interview-learning-plan-actions";
import TrendChart from "../mock-interview/TrendChart";
import JobReadyVerdict from "./JobReadyVerdict";
import { useFeatureFlags } from "./FeatureFlagsProvider";
import { buildHomeSummary } from "@/lib/interview/homeSummary";
import type { ProgressView } from "@/lib/interview/progress";
import type { MyLearningPlan } from "../interview-learning-plan-actions";
import { buildTopicsHref } from "@/lib/topics/mode";

type Status = "loading" | "ready" | "error";

interface WidgetSource<T> {
  status: "idle" | "loading" | "ready" | "error";
  data: T;
  reload: () => void;
}

/** Dashboard-fed data; without it the widget loads its own progress and plan. */
export interface InterviewWidgetSources {
  progress: WidgetSource<ProgressView | null>;
  plan: WidgetSource<MyLearningPlan | null>;
}

const card = "rounded-2xl border border-slate-800 bg-slate-900 px-3.5 sm:px-5 py-3.5 sm:py-4 flex flex-col gap-3.5";
const linkCls =
  "text-[13px] font-medium text-indigo-300 hover:text-indigo-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";

export default function InterviewProgressWidget({
  hideRevise = false,
  verdictElsewhere = false,
  sources,
}: { hideRevise?: boolean; verdictElsewhere?: boolean; sources?: InterviewWidgetSources } = {}) {
  const { interview } = useFeatureFlags();
  const showProgress = Boolean(interview.progressTracking);
  const showPlan = Boolean(interview.learningPlan);
  const verdictOn = showProgress && Boolean(interview.enabled) && Boolean(interview.jobReadyVerdict);

  const [ownStatus, setStatus] = useState<Status>("loading");
  const [ownProgress, setProgress] = useState<ProgressView | null>(null);
  const [ownPlan, setPlan] = useState<MyLearningPlan | null>(null);
  const [ownProgressFailed, setProgressFailed] = useState(false);
  const [ownPlanFailed, setPlanFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  const load = useCallback(async () => {
    setStatus("loading");
    const [p, l] = await Promise.allSettled([
      showProgress ? getMyInterviewProgress() : Promise.resolve(null),
      showPlan ? getMyLearningPlan() : Promise.resolve(null),
    ]);
    const pFail = p.status === "rejected";
    const lFail = l.status === "rejected";
    setProgress(p.status === "fulfilled" ? p.value : null);
    setPlan(l.status === "fulfilled" ? l.value : null);
    setProgressFailed(pFail);
    setPlanFailed(lFail);
    const requested = (showProgress ? 1 : 0) + (showPlan ? 1 : 0);
    const failed = (pFail ? 1 : 0) + (lFail ? 1 : 0);
    setStatus(requested > 0 && failed === requested ? "error" : "ready");
  }, [showProgress, showPlan]);

  useEffect(() => {
    if (sources) return;
    let cancelled = false;
    load().catch(() => {
      if (!cancelled) setStatus("error");
    });
    return () => {
      cancelled = true;
    };
  }, [load, attempt, sources]);

  // Idle sources were not requested, so they neither load nor fail.
  const requested = sources ? [sources.progress, sources.plan].filter((x) => x.status !== "idle") : [];
  const failedSources = requested.filter((x) => x.status === "error");
  const status: Status = !sources
    ? ownStatus
    : requested.some((x) => x.status === "loading")
      ? "loading"
      : requested.length > 0 && failedSources.length === requested.length
        ? "error"
        : "ready";
  const progress = sources ? (sources.progress.status === "ready" ? sources.progress.data : null) : ownProgress;
  const plan = sources ? (sources.plan.status === "ready" ? sources.plan.data : null) : ownPlan;
  const progressFailed = sources ? sources.progress.status === "error" : ownProgressFailed;
  const planFailed = sources ? sources.plan.status === "error" : ownPlanFailed;

  const retry = () => {
    if (!sources) return setAttempt((n) => n + 1);
    failedSources.forEach((x) => x.reload());
  };

  const headingEl = (
    <h2 id="home-interview-progress" className="text-[15px] sm:text-base font-semibold text-slate-50">
      Interview progress
    </h2>
  );
  const heading = <div className="flex items-center">{headingEl}</div>;

  if (status === "loading") {
    return (
      <section className={card} aria-labelledby="home-interview-progress" aria-busy="true">
        {heading}
        <div data-testid="progress-skeleton" className="space-y-3 animate-pulse motion-reduce:animate-none">
          <div className="h-8 rounded-lg bg-white/[0.06]" />
          <div className="h-12 rounded-lg bg-white/[0.06]" />
          <div className="h-4 w-2/3 rounded bg-white/[0.06]" />
        </div>
        <span className="sr-only">Loading interview progress</span>
      </section>
    );
  }

  if (status === "error") {
    return (
      <section className={card} aria-labelledby="home-interview-progress">
        {heading}
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-300">
          <span>Couldn&apos;t load your interview progress.</span>
          <button
            type="button"
            onClick={retry}
            className="min-h-11 rounded-lg border border-indigo-400/40 px-3 text-xs font-medium text-indigo-200 hover:bg-indigo-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            Retry
          </button>
        </div>
      </section>
    );
  }

  const summary = buildHomeSummary(progress, plan);

  if (summary.isEmpty && !summary.plan) {
    return (
      <section className={card} aria-labelledby="home-interview-progress">
        {heading}
        {(progressFailed || planFailed) && (
          <p role="alert" className="text-xs text-red-300">Some progress data couldn&apos;t be loaded.</p>
        )}
        <p className="text-sm text-slate-300">
          No interviews completed yet. Practice a mock interview to track your score and topics to revise.
        </p>
        <Link href="/mock-interview" className={`${linkCls} inline-flex items-center min-h-11 sm:min-h-0`}>
          Start a mock interview
        </Link>
      </section>
    );
  }

  const planPct = summary.plan?.total ? (summary.plan.done / summary.plan.total) * 100 : 0;

  return (
    <section className={card} aria-labelledby="home-interview-progress">
      <div className="flex items-center">
        {headingEl}
        {showProgress && (
          <Link href="/mock-interview?tab=progress" className={`ml-auto ${linkCls}`}>
            Details
          </Link>
        )}
      </div>

      {showProgress && progressFailed && (
        <p role="alert" className="text-xs text-red-300">Couldn&apos;t load your score progress.</p>
      )}

      {showProgress && !progressFailed && (
        <>
          {summary.latestScore !== null && (
            <div className="flex items-end gap-4">
              <div className="flex flex-col">
                <span className="text-xs text-slate-400">Latest</span>
                <span className="text-[26px] leading-tight font-bold tabular-nums text-slate-50">
                  {summary.latestScore.toFixed(1)}
                </span>
              </div>
              {!verdictOn && summary.trendScores.length >= 2 && (
                <div className="flex-1 min-w-0">
                  <TrendChart points={summary.trendScores} className="w-full h-12 text-indigo-400" />
                </div>
              )}
            </div>
          )}

          {verdictOn && !verdictElsewhere && progress && progress.trend.length > 0 && (
            <JobReadyVerdict status="ready" trend={progress.trend} headingLevel="h3" id="widget-verdict" />
          )}

          {!hideRevise && summary.suggestions.length > 0 && (
            <div className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-[0.06em] text-slate-400">Revise next</h3>
              <ul className="flex flex-wrap gap-1.5">
                {summary.suggestions.map((s) => {
                  const chip = "inline-flex items-center rounded-full bg-amber-950 px-2.5 py-1.5 text-[13px] text-amber-200";
                  const label = `${s.topic} · ${s.averageScore.toFixed(1)}`;
                  return (
                    <li key={s.topic}>
                      {s.matchedTopic ? (
                        <Link
                          href={buildTopicsHref({ mode: "view", topicId: s.matchedTopic.id })}
                          className={`${chip} hover:bg-amber-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400`}
                        >
                          {label}
                          <span className="sr-only"> (open topic: {s.matchedTopic.title})</span>
                        </Link>
                      ) : (
                        <span className={chip}>{label}</span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </div>
          )}
        </>
      )}

      {showPlan && planFailed && (
        <p role="alert" className="text-xs text-red-300">Couldn&apos;t load your learning plan.</p>
      )}

      {showPlan && !planFailed && (
        <div className="flex flex-col gap-1.5">
          {summary.plan ? (
            <>
              <div className="flex text-[13px] text-slate-300">
                <span>Learning plan</span>
                <span className="ml-auto">
                  {summary.plan.done} of {summary.plan.total} done
                </span>
              </div>
              <div
                role="progressbar"
                aria-label="Learning plan progress"
                aria-valuemin={0}
                aria-valuemax={summary.plan.total}
                aria-valuenow={summary.plan.done}
                className="h-2 rounded-full bg-slate-800 overflow-hidden"
              >
                <div className="h-full bg-indigo-500" style={{ width: `${planPct}%` }} />
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-300">
              No learning plan yet.{" "}
              <Link href="/mock-interview?tab=learningPlan" className={linkCls}>
                Create your plan
              </Link>
            </p>
          )}
        </div>
      )}

      {(showProgress || showPlan) && (
        <div className="flex flex-wrap gap-4">
          {showProgress && (
            <Link href="/mock-interview?tab=progress" className={linkCls}>
              View progress
            </Link>
          )}
          {showPlan && (
            <Link href="/mock-interview?tab=learningPlan" className={linkCls}>
              Open learning plan
            </Link>
          )}
        </div>
      )}
    </section>
  );
}
