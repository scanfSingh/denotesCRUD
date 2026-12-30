/** What a report shows under one answer. Pure, safe in client code. */
import type { AnswerScoresState, ReportTurn } from "@/types/interview";

export interface AnswerResult {
  line?: { kind: "score" | "best" | "missing"; text: string };
  tip?: string;
}

/** `showBest`: the best practice score replaces the stored score where there is one. */
export function answerResult(
  turn: ReportTurn,
  scores: AnswerScoresState | undefined,
  showBest: boolean
): AnswerResult {
  if (!turn.answer?.trim()) return {};
  const ready = scores === "ready";
  const tip = ready && turn.tip ? { tip: turn.tip } : {};
  if (showBest && typeof turn.bestScore === "number") {
    return { line: { kind: "best", text: `Best: ${turn.bestScore} / 10` }, ...tip };
  }
  if (!ready) return {};
  return typeof turn.score === "number"
    ? { line: { kind: "score", text: `Score: ${turn.score}/10` }, ...tip }
    : { line: { kind: "missing", text: "Not scored" }, ...tip };
}
