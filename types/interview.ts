/** Shared result types of the interview actions. Types only, safe in client code. */
import type { AI_LIMIT_ERROR_CODE } from "./aiLimits";
import type { AI_BUDGET_ERROR_CODE } from "./aiSpend";

export type InterviewFailureCode =
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "EMPTY_ANSWER"
  /** Over the length limit; nothing was saved. */
  | "ANSWER_TOO_LONG"
  | typeof AI_LIMIT_ERROR_CODE
  | typeof AI_BUDGET_ERROR_CODE
  /** The answer is saved, the next question did not arrive. */
  | "QUESTION_FAILED"
  /** Saving failed for a technical reason; sending again is safe. */
  | "ANSWER_NOT_SAVED"
  /** The answer belongs to a question that is no longer open. */
  | "MOVED_ON"
  | "ALREADY_FINISHED"
  /** Scoring is running, so this text was not saved. */
  | "ANSWER_BLOCKED_BY_SCORING"
  | "SCORING_IN_PROGRESS"
  | "SCORING_FAILED"
  | "NO_ANSWERS"
  | "ANSWERS_APPEARED"
  | "CLOSE_FAILED"
  /** Opening an interrupted interview: practice, or no question left. */
  | "NOT_CONTINUABLE"
  | "OPEN_FAILED"
  /** Practice retry, and opening an interrupted interview. */
  | "TIME_UP"
  // Practice retry only.
  | "NOT_RETRYABLE"
  | "RETRY_FAILED";

export interface InterviewFailure {
  success: false;
  /** Complete text to show. Pages loaded before this release read only this. */
  error: string;
  code: InterviewFailureCode;
  /** What was refused; set for limits, QUESTION_FAILED and SCORING_*. */
  stage?: "question" | "scoring" | "retry";
  /** The answer sent with this request is stored. */
  answerSaved?: true;
  /** Saved answers, counted on the server; set for the stages "question" and "scoring" when known. */
  answeredCount?: number;
}

/** One question of a saved interview; `answer` is left out when blank. */
export interface SavedTurn {
  question: string;
  answer?: string;
}

/** An answer and the 0-based index of the question it was written for. */
export interface AnswerInput {
  text: string;
  turnIndex: number;
}

/** One question of a finished interview, as its owner's report shows it. */
export interface ReportTurn {
  question: string;
  answer?: string;
  /** Practice only: the best score across attempts. */
  bestScore?: number;
  /** The stored score (1-10) and tip of this answer. */
  score?: number;
  tip?: string;
}

/** Missing = scores are switched off: show nothing about them. */
export type AnswerScoresState = "ready" | "unavailable";
