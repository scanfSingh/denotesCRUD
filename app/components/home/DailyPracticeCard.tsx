"use client";

import { useEffect, useState } from "react";
import { getTodayPractice, submitDailyPractice } from "@/app/daily-practice-actions";
import type { DailyPracticeView } from "@/types/dailyPractice";
import { useFeatureFlags } from "../FeatureFlagsProvider";

const MIN_LEN = 20;
const MAX_LEN = 2000;

export default function DailyPracticeCard() {
  const flags = useFeatureFlags();
  const enabled = Boolean(flags.dailyPractice?.enabled);
  const [view, setView] = useState<DailyPracticeView | null>(null);
  const [loading, setLoading] = useState(enabled);
  const [answer, setAnswer] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    getTodayPractice()
      .then((v) => {
        if (!cancelled) setView(v);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [enabled]);

  if (!enabled) return null;
  if (!loading && !view) return null;

  const length = answer.trim().length;
  const canSubmit = length >= MIN_LEN && length <= MAX_LEN && !submitting;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await submitDailyPractice(answer);
      if (result.success) setView(result.view);
      else setError(result.error);
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-labelledby="home-daily-practice"
      className="rounded-2xl border border-slate-800 bg-slate-900 px-3.5 sm:px-5 py-3 sm:py-4 flex flex-col gap-3"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 id="home-daily-practice" className="text-[15px] sm:text-base font-semibold text-slate-50">
          Daily practice
        </h2>
        {view && (
          <p className="text-[13px] text-slate-300">
            Current streak {view.current} {view.current === 1 ? "day" : "days"}, best {view.best}
          </p>
        )}
      </div>

      {loading && <p className="text-[13px] text-slate-400">Loading today&apos;s question...</p>}

      {view && (
        <>
          <p className="text-sm text-slate-50">{view.question}</p>

          {view.status === "assigned" ? (
            <form onSubmit={submit} className="flex flex-col gap-2">
              <label htmlFor="daily-practice-answer" className="text-[13px] text-slate-300">
                Your answer
              </label>
              <textarea
                id="daily-practice-answer"
                value={answer}
                onChange={(e) => setAnswer(e.target.value)}
                rows={4}
                maxLength={MAX_LEN}
                disabled={submitting}
                aria-describedby="daily-practice-hint"
                className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-50 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
              />
              <p id="daily-practice-hint" className="text-[12px] text-slate-400">
                {length}/{MAX_LEN} characters (at least {MIN_LEN})
              </p>
              <div>
                <button
                  type="submit"
                  disabled={!canSubmit}
                  className="min-h-[44px] rounded-lg bg-indigo-500 px-4 text-sm font-medium text-slate-50 hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {submitting ? "Scoring..." : "Submit answer"}
                </button>
              </div>
            </form>
          ) : (
            <div aria-live="polite" className="flex flex-col gap-1">
              <p className="text-sm font-medium text-slate-50">Score {view.score} out of 10</p>
              {view.feedback && <p className="text-[13px] text-slate-300">{view.feedback}</p>}
              <p className="text-[13px] text-slate-400">Come back tomorrow for a new question.</p>
            </div>
          )}

          {error && (
            <p role="alert" className="text-[13px] text-red-300">
              {error}
            </p>
          )}
        </>
      )}
    </section>
  );
}
