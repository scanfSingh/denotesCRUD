"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  getMyLearningPlan,
  generateMyLearningPlan,
  setLearningPlanItemDone,
  type MyLearningPlan,
} from "../interview-learning-plan-actions";
import { buildTopicsHref } from "@/lib/topics/mode";
import ReportLink from "../components/ReportLink";

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 } as const;

export default function LearningPlanPanel({ active = true }: { active?: boolean }) {
  const [data, setData] = useState<MyLearningPlan | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!active || data) return;
    let cancelled = false;
    getMyLearningPlan()
      .then((v) => {
        if (!cancelled) setData(v);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [active, data]);

  async function handleGenerate() {
    setGenerating(true);
    setError(null);
    try {
      const res = await generateMyLearningPlan();
      if (!res.success) {
        setError(res.error);
        return;
      }
      setData({ plan: res.plan, completedSessionCount: res.completedSessionCount, stale: false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate your learning plan");
    } finally {
      setGenerating(false);
    }
  }

  async function handleToggle(topicKey: string, done: boolean) {
    setError(null);
    const apply = (value: boolean) =>
      setData((d) =>
        d && d.plan
          ? {
              ...d,
              plan: {
                ...d.plan,
                topics: d.plan.topics.map((t) => (t.topicKey === topicKey ? { ...t, done: value } : t)),
              },
            }
          : d
      );
    apply(done);
    try {
      const res = await setLearningPlanItemDone(topicKey, done);
      if (!res.success) {
        apply(!done);
        setError(res.error || "Failed to update the plan item");
      }
    } catch {
      apply(!done);
      setError("Failed to update the plan item");
    }
  }

  const card = "rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5";

  if (loadError) {
    return <div className={card}><p className="text-sm text-red-400" role="alert">Couldn&apos;t load your learning plan.</p></div>;
  }
  if (!data) {
    return <div className={card}><p className="text-sm text-slate-400">Loading learning plan...</p></div>;
  }

  const { plan, completedSessionCount, stale } = data;

  if (!plan && completedSessionCount === 0) {
    return (
      <div className={card}>
        <p className="text-sm text-slate-300">
          No learning plan yet. Finish a mock interview first, then come back to get a plan of what to study next.
        </p>
      </div>
    );
  }

  if (!plan) {
    return (
      <div className={`${card} text-center`}>
        <p className="text-sm text-slate-300 mb-4">
          Build a plan of what to study next from your weakest topics and interview feedback.
        </p>
        {error && <p className="mb-3 text-xs text-red-400" role="alert">{error}</p>}
        <button
          type="button"
          onClick={handleGenerate}
          disabled={generating}
          className="rounded-lg bg-purple-600 hover:bg-purple-500 px-4 py-2 text-sm font-medium text-white disabled:opacity-50"
        >
          {generating ? "Generating your plan..." : "Generate plan"}
        </button>
      </div>
    );
  }

  const items = plan.topics
    .map((t, i) => ({ t, i }))
    .sort((a, b) => PRIORITY_ORDER[a.t.priority] - PRIORITY_ORDER[b.t.priority] || a.i - b.i)
    .map(({ t }) => t);
  const doneCount = items.filter((t) => t.done).length;

  return (
    <div className="space-y-4">
      {stale && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          <span>New interviews since this plan</span>
          <button
            type="button"
            onClick={handleGenerate}
            disabled={generating}
            className="rounded-lg border border-amber-400/40 px-3 py-1 text-xs font-medium hover:bg-amber-500/10 disabled:opacity-50"
          >
            {generating ? "Regenerating..." : "Regenerate plan"}
          </button>
        </div>
      )}

      {error && <p className="text-xs text-red-400" role="alert">{error}</p>}

      <div className="rounded-2xl border border-purple-500/20 bg-gradient-to-br from-purple-500/[0.07] via-white/[0.03] to-transparent p-5">
        <div className="flex items-start justify-between gap-3 mb-3">
          <p className="text-sm text-slate-200 leading-relaxed">{plan.overallSummary}</p>
          {!stale && (
            <button
              type="button"
              onClick={handleGenerate}
              disabled={generating}
              className="shrink-0 text-xs font-medium text-purple-300 hover:text-purple-200 disabled:opacity-50"
            >
              {generating ? "Refreshing..." : "Refresh"}
            </button>
          )}
        </div>
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-400">
            {doneCount} of {items.length} done
          </p>
          <ReportLink href="/reports/learning-plan" />
        </div>

        <ul className="space-y-2.5">
          {items.map((t) => (
            <li
              key={t.topicKey}
              className={`rounded-lg bg-white/[0.04] border border-white/[0.08] px-3 py-2.5 ${t.done ? "opacity-50" : ""}`}
            >
              <div className="flex items-start gap-2.5">
                <input
                  type="checkbox"
                  checked={t.done}
                  onChange={(e) => handleToggle(t.topicKey, e.target.checked)}
                  aria-label={`Mark done: ${t.topic}`}
                  className="mt-1 h-4 w-4 shrink-0 accent-purple-500"
                />
                <span
                  className={`mt-0.5 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${
                    t.priority === "high"
                      ? "bg-red-500/20 text-red-300"
                      : t.priority === "medium"
                      ? "bg-amber-500/20 text-amber-300"
                      : "bg-slate-500/20 text-slate-300"
                  }`}
                >
                  {t.priority}
                </span>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <p className={`text-sm font-medium text-white ${t.done ? "line-through" : ""}`}>{t.topic}</p>
                    {typeof t.averageScore === "number" && (
                      <span className="text-xs tabular-nums text-slate-400">
                        {t.averageScore.toFixed(1)}/10 avg · {t.answerCount ?? 0}{" "}
                        {t.answerCount === 1 ? "answer" : "answers"}
                      </span>
                    )}
                    {t.matchedTopic && (
                      <Link href={buildTopicsHref({ mode: "view", topicId: t.matchedTopic.id })} className="text-xs font-medium text-purple-300 hover:text-purple-200">
                        Open topic: {t.matchedTopic.title}
                      </Link>
                    )}
                  </div>
                  <p className="text-xs text-slate-400 mt-0.5">{t.reason}</p>
                  {t.steps.length > 0 && (
                    <ul className="mt-2 list-disc pl-4 space-y-1 text-xs text-slate-300">
                      {t.steps.map((s, i) => (
                        <li key={i}>{s}</li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>

        <p className="mt-4 text-xs text-slate-500">
          Based on {plan.basedOnSessionCount} interview{plan.basedOnSessionCount === 1 ? "" : "s"} · updated{" "}
          {new Date(plan.generatedAt).toLocaleDateString()}
        </p>
      </div>
    </div>
  );
}
