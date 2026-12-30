import { answerResult } from "@/lib/interview/answerResult";
import { MESSAGES } from "@/lib/interview/messages";
import type { AnswerScoresState, ReportTurn } from "@/types/interview";

const LINE_CLASS = {
  score: "text-right text-xs font-medium text-slate-200 tabular-nums",
  best: "text-right text-xs text-slate-400",
  missing: "text-right text-xs text-slate-400",
};

/** The questions and answers of a finished interview, each answer with its stored score and tip. */
export default function Transcript({
  turns,
  scores,
  showBest,
}: {
  turns: ReportTurn[];
  /** Missing = scores are switched off: nothing is said about them. */
  scores?: AnswerScoresState;
  /** Practice: show the best score where there is one. */
  showBest: boolean;
}) {
  return (
    <>
      {scores === "unavailable" && (
        <p className="mb-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-200">
          {MESSAGES.scoresUnavailable}
        </p>
      )}
      <ol role="list" className="space-y-4">
        {turns.map((t, i) => {
          const { line, tip } = answerResult(t, scores, showBest);
          return (
            <li key={i} className="space-y-2">
              <div className="flex justify-start">
                <div className="max-w-[85%] rounded-lg bg-white/[0.06] px-3 py-2 text-sm text-slate-100 break-words">
                  <span className="sr-only">Question {i + 1}: </span>
                  {t.question}
                </div>
              </div>
              {t.answer?.trim() && (
                <div className="flex justify-end">
                  <div className="max-w-[85%] rounded-lg bg-purple-600 px-3 py-2 text-sm text-white whitespace-pre-wrap break-words">
                    <span className="sr-only">Your answer: </span>
                    {t.answer}
                  </div>
                </div>
              )}
              {line && <p className={LINE_CLASS[line.kind]}>{line.text}</p>}
              {tip && (
                <div className="flex justify-end">
                  <p className="max-w-[85%] rounded-lg border border-white/[0.08] bg-white/[0.04] px-3 py-2 text-sm text-slate-200 whitespace-pre-wrap break-words">
                    <span className="font-medium text-amber-400">Tip: </span>
                    {tip}
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </>
  );
}
