/** Limits for asking questions and for ending and scoring an interview. No imports, safe in client code. */

/** Longest time for one question or scoring attempt: main service and backup together. */
export const AI_DEADLINE_MS = 45_000;
/** Longest share of the main service while a backup is available. */
export const AI_PRIMARY_MS = 30_000;
/** A scoring claim older than this no longer counts. */
export const SCORING_LEASE_MS = 120_000;
/** A question claim older than this no longer counts. */
export const QUESTION_LEASE_MS = 120_000;
/** Final-scoring attempts outside the daily limit. */
export const FREE_SCORING_ATTEMPTS = 3;
