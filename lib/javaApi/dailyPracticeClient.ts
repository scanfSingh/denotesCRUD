// Server-only wrappers for the Java daily-practice API. Returns only what `toView` needs (never the answer).
import type { PracticeDayDoc } from "@/lib/dailyPractice/store";
import type { StreakState } from "@/lib/dailyPractice/streak";
import { javaFetch, JavaApiHttpError, JavaApiUnavailable } from "./client";

export type JavaPracticeDay = Pick<PracticeDayDoc, "day" | "topic" | "question" | "status" | "score" | "feedback">;

export interface JavaDayResult {
  doc: JavaPracticeDay;
  streak: StreakState | null;
  /** Only present on `complete`: true when this call won the assigned -> completed transition. */
  won?: boolean;
}

interface DayResponseJson {
  day?: { day?: unknown; topic?: unknown; question?: unknown; status?: unknown; score?: unknown; feedback?: unknown };
  streak?: { current?: unknown; best?: unknown; lastDay?: unknown } | null;
  won?: unknown;
}

const slice = "dailyPractice" as const;
const enc = encodeURIComponent;
const NOT_FOUND_TEXT = "Day not found";

function bad(): never {
  throw new JavaApiUnavailable("java api returned an unexpected response");
}

export function toResult(r: DayResponseJson | null): JavaDayResult {
  const d = r?.day;
  if (!d || typeof d.day !== "string" || typeof d.topic !== "string" || typeof d.question !== "string") bad();
  if (d.status !== "assigned" && d.status !== "completed") bad();
  const doc: JavaPracticeDay = { day: d.day, topic: d.topic, question: d.question, status: d.status };
  if (d.status === "completed") {
    if (typeof d.score === "number") doc.score = d.score;
    if (typeof d.feedback === "string") doc.feedback = d.feedback;
  }
  const s = r?.streak;
  let streak: StreakState | null = null;
  if (s) {
    if (typeof s.current !== "number" || typeof s.best !== "number" || typeof s.lastDay !== "string") bad();
    streak = { current: s.current, best: s.best, lastDay: s.lastDay };
  }
  return { doc, streak, ...(typeof r?.won === "boolean" ? { won: r.won } : {}) };
}

/** Only the exact `Day not found` answer is a definite "no day"; any other 4xx (e.g. route missing) is unavailable. */
function isDayNotFound(e: unknown): boolean {
  return e instanceof JavaApiHttpError && e.status === 404 && e.message === NOT_FOUND_TEXT;
}

function unexpected(e: unknown): never {
  if (e instanceof JavaApiHttpError) throw new JavaApiUnavailable(`java api status ${e.status}`);
  throw e;
}

/** Idempotent POST: assigns the day on first view, otherwise returns the stored one. */
export async function javaOpenDay(userId: string, day: string): Promise<JavaDayResult> {
  try {
    return toResult(await javaFetch<DayResponseJson>({ method: "POST", path: `/api/v1/daily-practice/days/${enc(day)}/open`, userId, slice }));
  } catch (e) {
    return unexpected(e);
  }
}

/** Returns null when the user has no day for `day` (Mongo `findOne` miss). */
export async function javaGetDay(userId: string, day: string): Promise<JavaDayResult | null> {
  try {
    return toResult(await javaFetch<DayResponseJson>({ method: "GET", path: `/api/v1/daily-practice/days/${enc(day)}`, userId, slice }));
  } catch (e) {
    if (isDayNotFound(e)) return null;
    return unexpected(e);
  }
}

/** Write. Returns null on a definite `Day not found`; any other failure may have been applied: never retry or fall back. */
export async function javaCompleteDay(
  userId: string,
  day: string,
  body: { answer: string; score: number; feedback: string }
): Promise<JavaDayResult | null> {
  try {
    return toResult(
      await javaFetch<DayResponseJson>({ method: "POST", path: `/api/v1/daily-practice/days/${enc(day)}/complete`, userId, body, slice })
    );
  } catch (e) {
    if (isDayNotFound(e)) return null;
    return unexpected(e);
  }
}
