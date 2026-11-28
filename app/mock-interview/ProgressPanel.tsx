"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { getMyInterviewProgress, getMyRevisionTip } from "../interview-progress-actions";
import type { ProgressView } from "@/lib/interview/progress";

type TipState = { loading?: boolean; tip?: string; error?: string };

function TrendChart({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const w = 240;
  const h = 48;
  const step = w / (points.length - 1);
  const d = points
    .map((s, i) => `${i === 0 ? "M" : "L"}${(i * step).toFixed(1)},${(h - ((s - 1) / 9) * h).toFixed(1)}`)
    .join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full max-w-xs h-12 text-purple-400" role="img" aria-label="Score trend">
      <path d={d} fill="none" stroke="currentColor" strokeWidth="2" />
    </svg>
  );
}

export default function ProgressPanel({ active = true }: { active?: boolean }) {
  const [view, setView] = useState<ProgressView | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [tips, setTips] = useState<Record<string, TipState>>({});

  useEffect(() => {
    if (!active || view) return;
    let cancelled = false;
    getMyInterviewProgress()
      .then((v) => {
        if (!cancelled) setView(v);
      })
      .catch(() => {
        if (!cancelled) setLoadError(true);
      });
    return () => {
      cancelled = true;
    };
  }, [active, view]);

  async function requestTip(topic: string) {
    setTips((t) => ({ ...t, [topic]: { loading: true } }));
    try {
      const res = await getMyRevisionTip(topic);
      setTips((t) => ({
        ...t,
        [topic]: res.success ? { tip: res.tip } : { error: res.error },
      }));
    } catch {
      setTips((t) => ({ ...t, [topic]: { error: "Failed to generate a tip" } }));
    }
  }

  const card = "rounded-2xl border border-white/[0.08] bg-white/[0.03] p-5";

  if (loadError) {
    return <div className={card}><p className="text-sm text-red-400" role="alert">Couldn&apos;t load your progress.</p></div>;
  }
  if (!view) {
    return <div className={card}><p className="text-sm text-slate-400">Loading progress...</p></div>;
  }
  if (view.trend.length === 0 && !view.hasAnswerData) {
    return (
      <div className={card}>
        <p className="text-sm text-slate-300">
          No progress yet. Complete a mock interview to see your score trend and topics to revise.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className={card} aria-labelledby="progress-trend">
        <h2 id="progress-trend" className="text-sm font-semibold text-white mb-3">Score trend</h2>
        {view.trend.length === 0 ? (
          <p className="text-sm text-slate-400">No scored sessions yet.</p>
        ) : (
          <>
            <TrendChart points={view.trend.map((p) => p.score)} />
            <ul className="mt-3 space-y-1">
              {view.trend.map((p) => (
                <li key={p.sessionId} className="flex justify-between text-sm text-slate-300">
                  <span>
                    {new Date(p.completedAt).toLocaleDateString()} · {p.role}
                  </span>
                  <span className="tabular-nums font-semibold text-white">{p.score}/10</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      <section className={card} aria-labelledby="progress-topics">
        <h2 id="progress-topics" className="text-sm font-semibold text-white mb-3">By topic</h2>
        {view.topics.length === 0 ? (
          <p className="text-sm text-slate-400">
            No per-answer data yet. Topic scores appear after your next completed interview.
          </p>
        ) : (
          <ul className="space-y-3">
            {view.topics.map((t) => (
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
        )}
      </section>

      <section className={card} aria-labelledby="progress-revise">
        <h2 id="progress-revise" className="text-sm font-semibold text-white mb-3">Revise next</h2>
        {view.suggestions.length === 0 ? (
          <p className="text-sm text-slate-400">
            {view.hasAnswerData ? "No weak topics right now. Nice work." : "Nothing to revise yet."}
          </p>
        ) : (
          <ul className="space-y-4">
            {view.suggestions.map((s) => {
              const tip = tips[s.topic];
              return (
                <li key={s.topic} className="text-sm text-slate-300">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-white">{s.topic}</span>
                      <span className="ml-2 tabular-nums text-slate-400">
                        {s.averageScore.toFixed(1)}/10 avg · {s.weakCount} weak {s.weakCount === 1 ? "answer" : "answers"}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      {s.matchedTopic && (
                        <Link href="/topics-view" className="text-xs font-medium text-purple-300 hover:text-purple-200">
                          Open topic: {s.matchedTopic.title}
                        </Link>
                      )}
                      <button
                        type="button"
                        onClick={() => requestTip(s.topic)}
                        disabled={tip?.loading}
                        aria-label={`Get a tip for ${s.topic}`}
                        className="rounded-lg border border-purple-500/30 px-3 py-1 text-xs font-medium text-purple-200 hover:bg-purple-500/10 disabled:opacity-50"
                      >
                        {tip?.loading ? "Getting tip..." : "Get a tip"}
                      </button>
                    </div>
                  </div>
                  {tip?.tip && <p className="mt-2 text-slate-300 whitespace-pre-line">{tip.tip}</p>}
                  {tip?.error && <p className="mt-2 text-red-400" role="alert">{tip.error}</p>}
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
