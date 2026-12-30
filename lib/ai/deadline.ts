/**
 * Time limits of AI requests. A route or action notes when it started, gets one
 * end time from `aiDeadline` just before its AI work, and passes it down.
 */
import { AI_DEADLINE_MS, AI_PRIMARY_MS } from "@/lib/interview/finishConfig";

/** AI work ends this long after the request started; the platform stops the request at 60 seconds. */
export const REQUEST_END_MS = 52_000;
/** Longest share of the main service in notes chat, where the search comes first. */
export const CHAT_PRIMARY_MS = 25_000;
/** A later topic of a CV step starts only with at least this much time left. */
export const MIN_TOPIC_START_MS = 15_000;

export interface AiCallOptions {
  /** Epoch ms at which the whole call, backup included, must have ended. */
  deadlineAt?: number;
  /** Longest share of the main service while a backup is available. */
  primaryMs?: number;
}

/** When all AI work of a request must have ended. Call it directly before that work. */
export function aiDeadline(requestStartedAt: number): number {
  return Math.min(Date.now() + AI_DEADLINE_MS, requestStartedAt + REQUEST_END_MS);
}

/** Time for the next request: capped while a backup can still follow. Throws when none is left. */
export function requestTime(
  deadlineAt: number | undefined,
  hasBackup: boolean,
  primaryMs: number = AI_PRIMARY_MS
): number | undefined {
  if (deadlineAt === undefined) return undefined;
  const left = deadlineAt - Date.now();
  if (left <= 0) throw new Error("No time left for an AI request");
  return hasBackup ? Math.min(primaryMs, left) : left;
}

/** Runs a request with an optional time limit; without one, no signal is passed. */
export async function withTimeout<T>(
  timeoutMs: number | undefined,
  run: (signal?: AbortSignal) => Promise<T>
): Promise<T> {
  if (timeoutMs === undefined) return run();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error("AI request timed out"));
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
}
