/** Constants for the "get job ready" CV flow (no env vars: see design.md). */

export const MAX_CV_TOPICS = 12;
/** Items whose notes are written per generate request (keeps each call well under 60 s). */
export const BATCH_SIZE = 3;
export const UPLOAD_COOLDOWN_MS = 30_000;
export const DAILY_UPLOAD_CAP = 10;
/** A generation lock older than this is treated as abandoned. */
export const LOCK_TTL_MS = 2 * 60_000;
export const NOTES_MAX_CHARS = 900;
export const NOTES_MAX_BULLETS = 6;
export const MAX_TOPIC_TITLE_CHARS = 80;
export const CV_SUBJECT_TITLE = "From my CV";
export const MAX_TOMBSTONES = 200;
/** Client-side pre-check only; the server enforces `interviewConfig.maxResumeBytes`. */
export const CLIENT_MAX_CV_BYTES = 5 * 1024 * 1024;
