/**
 * Adds the stored per-answer scores to the turns of a finished interview.
 * Server only. Reads only, never calls the AI, and logs ids, never content.
 */
import { resolvedFlags } from "@/lib/export/enabled";
import { logError } from "@/lib/logger";
import type { AnswerScoresState, ReportTurn } from "@/types/interview";
import { getAnswerScoresForSession, type InterviewAnswerScoreDoc } from "./answerScoreStore";

const isScore = (v: unknown): v is number => typeof v === "number" && v >= 1 && v <= 10;

/**
 * A row's `turnIndex` counts answered turns only. The stored question and
 * answer must also be the turn's own; otherwise the turn gets no score.
 */
export function matchScores(turns: ReportTurn[], rows: InterviewAnswerScoreDoc[]): ReportTurn[] {
  let answered = 0;
  return turns.map((turn) => {
    if (!turn.answer?.trim()) return turn;
    const index = answered++;
    const row = rows.find(
      (r) => r.turnIndex === index && r.question === turn.question && r.answer === turn.answer && isScore(r.score)
    );
    return row ? { ...turn, score: row.score, ...(row.tip ? { tip: row.tip } : {}) } : turn;
  });
}

/** The turns with their scores; no `scores` while scores are switched off. Never throws. */
export async function withAnswerScores(
  userId: string,
  sessionId: string,
  turns: ReportTurn[]
): Promise<{ turns: ReportTurn[]; scores?: AnswerScoresState }> {
  const flags = await resolvedFlags();
  if (!flags.interview?.progressTracking) return { turns };
  try {
    return { turns: matchScores(turns, await getAnswerScoresForSession(userId, sessionId)), scores: "ready" };
  } catch (error) {
    logError("lib/interview/reportScores", error, { userId, sessionId });
    return { turns, scores: "unavailable" };
  }
}
