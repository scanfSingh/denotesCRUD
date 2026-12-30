/**
 * Pure helpers for mock interview sessions: answered-turn counting,
 * id validation, and mapping a stored session to the client shapes.
 */
import type { AnswerScoresState, ReportTurn, SavedTurn } from "@/types/interview";
import type { InterviewTurn } from "./generator";
import type { InterviewFeedback, InterviewSessionDoc } from "./store";
import { normalizeSessionSettings, type InterviewMode, type InterviewRound } from "./rounds";

/** Answers given, and the number the interview needed to count towards Job ready. */
export interface AnswerShortfall {
  answered: number;
  needed: number;
}

export interface InterviewDetailView {
  id: string;
  role: string;
  difficulty: string;
  durationMinutes: number;
  createdAt: string;
  completedAt?: string;
  feedback: InterviewFeedback;
  round: InterviewRound;
  mode: InterviewMode;
  /** Only ever true: the interview does not count towards Job ready. */
  excludedFromVerdict?: true;
  /** Only on an interview stored as excluded: why it does not count. */
  tooFewAnswers?: AnswerShortfall;
  turns: ReportTurn[];
  /** Set by withAnswerScores; missing while scores are switched off. */
  scores?: AnswerScoresState;
}

/** Number of turns with a non-blank answer. */
export function countAnsweredTurns(turns: Pick<InterviewTurn, "answer">[]): number {
  return turns.filter((t) => typeof t.answer === "string" && t.answer.trim().length > 0).length;
}

/** Set for a real interview with fewer answers than the minimum stored with it; else null. */
export function answerShortfall(
  session: Pick<InterviewSessionDoc, "mode" | "turns" | "minAnswersForVerdict">
): AnswerShortfall | null {
  const needed = session.minAnswersForVerdict;
  if (needed === undefined || normalizeSessionSettings(session).mode === "practice") return null;
  const answered = countAnsweredTurns(session.turns);
  return answered < needed ? { answered, needed } : null;
}

/** The saved questions and answers only; levels, scores and feedback are never included. */
export function toSavedTurns(turns: InterviewTurn[]): SavedTurn[] {
  return turns.map(({ question, answer }) => ({ question, ...(answer?.trim() ? { answer } : {}) }));
}

/** True only for a 24-character hex string (a valid ObjectId). */
export function isValidSessionId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-fA-F]{24}$/.test(id);
}

/** Maps a session with feedback to the client shape; resume text is never included. */
export function toInterviewDetail(
  doc: InterviewSessionDoc & { _id: { toString(): string }; feedback: InterviewFeedback }
): InterviewDetailView {
  const shortfall = doc.excludedFromVerdict === true ? answerShortfall(doc) : null;
  return {
    id: doc._id.toString(),
    role: doc.role,
    difficulty: doc.difficulty,
    durationMinutes: doc.durationMinutes,
    createdAt: doc.createdAt.toISOString(),
    completedAt: doc.completedAt?.toISOString(),
    feedback: doc.feedback,
    ...(({ round, mode }) => ({ round, mode }))(normalizeSessionSettings(doc)),
    ...(doc.excludedFromVerdict === true ? { excludedFromVerdict: true as const } : {}),
    ...(shortfall ? { tooFewAnswers: shortfall } : {}),
    turns: doc.turns.map((t) => ({
      question: t.question,
      answer: t.answer,
      ...(typeof t.bestScore === "number" ? { bestScore: t.bestScore } : {}),
    })),
  };
}
