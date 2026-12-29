"use client";

import { useEffect, useRef } from "react";
import type { AnswerFeedback } from "@/lib/interview/rounds";

interface Props {
  /** null = the model gave no usable feedback for this answer. */
  feedback: AnswerFeedback | null;
  /** Keeps the buttons focusable but inactive. */
  busy?: boolean;
  /** Feedback only: nothing can be retried or continued any more. */
  hideActions?: boolean;
  /** Best score across attempts, shown after a retry. */
  bestScore?: number | null;
  /** Show the best score line (only meaningful after a retry). Defaults to true. */
  showBest?: boolean;
  /** Error from a failed retry, shown above the actions. */
  error?: string | null;
  onRetry: () => void;
  onNext: () => void;
}

function Section({ title, items, tone }: { title: string; items: string[]; tone: string }) {
  if (items.length === 0) return null;
  return (
    <div className="mb-3">
      <p className={`text-xs font-medium uppercase tracking-wider mb-1.5 ${tone}`}>{title}</p>
      <ul className="space-y-1">
        {items.map((item, i) => (
          <li key={i} className="text-sm text-slate-300">
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Practice-mode feedback shown after each answer. Plain text only. */
export default function AnswerFeedbackPanel({
  feedback,
  busy = false,
  hideActions = false,
  bestScore,
  showBest = true,
  error,
  onRetry,
  onNext,
}: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  // Move focus to the feedback when it appears so keyboard/screen-reader users land on it.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section
      aria-live="polite"
      aria-labelledby="answer-feedback-title"
      className="border-t border-white/[0.06] bg-white/[0.03] px-5 py-4"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h3
          id="answer-feedback-title"
          ref={headingRef}
          tabIndex={-1}
          className="text-sm font-semibold text-white focus:outline-none"
        >
          {feedback ? "Feedback on this answer" : "Feedback unavailable for this answer"}
        </h3>
        {feedback && (
          <span className="text-lg font-bold text-purple-300 tabular-nums">{feedback.score} / 10</span>
        )}
      </div>

      {feedback && (
        <>
          <Section title="What you got right" items={feedback.right} tone="text-emerald-400" />
          <Section title="What was missing" items={feedback.missing} tone="text-amber-400" />
          <Section title="A strong answer would cover" items={feedback.strong} tone="text-sky-400" />
          {showBest && typeof bestScore === "number" && (
            <p className="mb-2 text-xs text-slate-400">Best score so far: {bestScore} / 10</p>
          )}
          <p className="mb-3 text-xs text-slate-400">Your best attempt is the one that counts.</p>
        </>
      )}

      {error && (
        <p role="alert" className="mb-3 text-sm text-red-400">
          {error}
        </p>
      )}

      {!hideActions && (
        <div className="flex flex-wrap gap-2">
          {feedback && (
            <button
              type="button"
              onClick={busy ? undefined : onRetry}
              aria-disabled={busy || undefined}
              className="min-h-11 rounded-lg border border-white/[0.15] px-4 py-2 text-sm font-medium text-slate-200 hover:bg-white/[0.06] focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 aria-disabled:opacity-50"
            >
              Retry this question
            </button>
          )}
          <button
            type="button"
            onClick={busy ? undefined : onNext}
            aria-disabled={busy || undefined}
            className="min-h-11 rounded-lg bg-purple-600 px-4 py-2 text-sm font-medium text-white hover:bg-purple-500 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 aria-disabled:opacity-50"
          >
            Next question
          </button>
        </div>
      )}
    </section>
  );
}
