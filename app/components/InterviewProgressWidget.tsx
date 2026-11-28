"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { getMyInterviewProgress } from "../interview-progress-actions";
import { getMyLearningPlan } from "../interview-learning-plan-actions";
import TrendChart from "../mock-interview/TrendChart";
import { useFeatureFlags } from "./FeatureFlagsProvider";
import { buildHomeSummary } from "@/lib/interview/homeSummary";
import type { ProgressView } from "@/lib/interview/progress";
import type { MyLearningPlan } from "../interview-learning-plan-actions";
import { buildTopicsHref } from "@/lib/topics/mode";

type Status = "loading" | "ready" | "error";

const card = "rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5 mb-6";

export default function InterviewProgressWidget() {
  const { interview } = useFeatureFlags();
  const showProgress = Boolean(interview.progressTracking);
  const showPlan = Boolean(interview.learningPlan);

  const [status, setStatus] = useState<Status>("loading");
  const [progress, setProgress] = useState<ProgressView | null>(null);
  const [plan, setPlan] = useState<MyLearningPlan | null>(null);
  const [progressFailed, setProgressFailed] = useState(false);
  const [planFailed, setPlanFailed] = useState(false);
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
    let cancelled = false;
    load().catch(() => {
      if (!cancelled) setStatus("error");
    });
    return () => {
      cancelled = true;
    };
  }, [load, attempt]);

  const heading = (
    <h2 id="home-interview-progress" className="text-sm font-semibold text-white mb-3">
      Interview progress
    </h2>
  );

  if (status === "loading") {
    return (
      <section className={card} aria-labelledby="home-interview-progress" aria-busy="true">
        {heading}
        <div data-testid="progress-skeleton" className="space-y-3 animate-pulse">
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
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-400">
          <span>Couldn&apos;t load your interview progress.</span>
          <button
            type="button"
            onClick={() => setAttempt((n) => n + 1)}
            className="rounded-lg border border-purple-500/30 px-3 py-1 text-xs font-medium text-purple-200 hover:bg-purple-500/10"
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
          <p role="alert" className="mb-2 text-xs text-red-400">Some progress data couldn&apos;t be loaded.</p>
        )}
        <p className="text-sm text-slate-300">
          No interviews completed yet. Practice a mock interview to track your score and topics to revise.
        </p>
        <Link
          href="/mock-interview"
          className="mt-3 inline-block text-sm font-medium text-purple-300 hover:text-purple-200"
        >
          Start a mock interview
        </Link>
      </section>
    );
  }

  const stat = "rounded-xl bg-white/[0.04] px-3 py-2";
  const statLabel = "text-[11px] uppercase tracking-wide text-slate-500";
  const statValue = "text-lg font-semibold text-white tabular-nums";
  const linkCls = "text-xs font-medium text-purple-300 hover:text-purple-200";

  return (
    <section className={card} aria-labelledby="home-interview-progress">
      {heading}

      <div className="grid grid-cols-3 gap-3">
        <div className={stat}>
          <p className={statLabel}>Sessions</p>
          <p className={statValue}>{summary.sessionsCompleted}</p>
        </div>
        {showProgress && (
          <>
            <div className={stat}>
              <p className={statLabel}>Latest</p>
              <p className={statValue}>{summary.latestScore === null ? "-" : `${summary.latestScore}/10`}</p>
            </div>
            <div className={stat}>
              <p className={statLabel}>Average</p>
              <p className={statValue}>{summary.averageScore === null ? "-" : `${summary.averageScore}/10`}</p>
            </div>
          </>
        )}
      </div>

      {showProgress && progressFailed && (
        <p role="alert" className="mt-3 text-xs text-red-400">Couldn&apos;t load your score progress.</p>
      )}

      {showProgress && !progressFailed && (
        <>
          {summary.trendScores.length >= 2 && (
            <div className="mt-4">
              <TrendChart points={summary.trendScores} />
            </div>
          )}

          {summary.weakestTopics.length > 0 && (
            <div className="mt-4">
              <h3 className="text-xs font-semibold text-slate-300 mb-2">Weakest topics</h3>
              <ul className="space-y-2">
                {summary.weakestTopics.map((t) => (
                  <li key={t.topic}>
                    <div className="flex justify-between text-sm text-slate-300">
                      <span>{t.topic}</span>
                      <span className="tabular-nums">
                        {t.averageScore.toFixed(1)}/10 avg · {t.answerCount} {t.answerCount === 1 ? "answer" : "answers"}
                      </span>
                    </div>
                    <div className="mt-1 h-1.5 rounded-full bg-white/[0.08]">
                      <div
                        className="h-1.5 rounded-full bg-purple-500"
                        style={{ width: `${Math.min(100, Math.max(0, t.averageScore * 10))}%` }}
                      />
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {summary.suggestions.length > 0 && (
            <div className="mt-4">
              <h3 className="text-xs font-semibold text-slate-300 mb-2">Revise next</h3>
              <ul className="space-y-1">
                {summary.suggestions.map((s) => (
                  <li key={s.topic} className="flex flex-wrap items-center justify-between gap-2 text-sm text-slate-300">
                    <span>{s.topic}</span>
                    {s.matchedTopic && (
                      <Link href={buildTopicsHref({ mode: "view", topicId: s.matchedTopic.id })} className={linkCls}>
                        Open topic: {s.matchedTopic.title}
                      </Link>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}

      {showPlan && planFailed && (
        <p role="alert" className="mt-3 text-xs text-red-400">Couldn&apos;t load your learning plan.</p>
      )}

      {showPlan && !planFailed && (
        <div className="mt-4">
          <h3 className="text-xs font-semibold text-slate-300 mb-2">Learning plan</h3>
          {summary.plan ? (
            <>
              <p className="text-sm text-slate-300">
                {summary.plan.done} of {summary.plan.total} done
              </p>
              <div
                role="progressbar"
                aria-label="Learning plan completion"
                aria-valuemin={0}
                aria-valuemax={summary.plan.total}
                aria-valuenow={summary.plan.done}
                className="mt-1 h-1.5 rounded-full bg-white/[0.08]"
              >
                <div
                  className="h-1.5 rounded-full bg-purple-500"
                  style={{ width: `${summary.plan.total ? (summary.plan.done / summary.plan.total) * 100 : 0}%` }}
                />
              </div>
            </>
          ) : (
            <p className="text-sm text-slate-400">
              No learning plan yet.{" "}
              <Link href="/mock-interview?tab=learningPlan" className={linkCls}>
                Create your plan
              </Link>
            </p>
          )}
        </div>
      )}

      {(showProgress || showPlan) && (
        <div className="mt-4 flex flex-wrap gap-4">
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
