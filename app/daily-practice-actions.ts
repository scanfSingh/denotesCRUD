"use server";

import { getCurrentUserId } from "./actions";
import { logError } from "@/lib/logger";
import { trackEvent } from "@/lib/analytics/events";
import { AiLimitError, aiBudgetActionResult, aiLimitActionResult, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { aiDeadline } from "@/lib/ai/deadline";
import { featureFlags } from "@/lib/featureFlags";
import { listCvTopicsForMatching } from "@/lib/jobReady/cvTopicStore";
import { getLatestSessionRole } from "@/lib/interview/store";
import { istDayKey } from "@/lib/dailyPractice/istDay";
import { displayStreak, type StreakState } from "@/lib/dailyPractice/streak";
import { pickDailyQuestion } from "@/lib/dailyPractice/questions";
import { MAX_ANSWER_LENGTH, MIN_ANSWER_LENGTH } from "@/lib/dailyPractice/limits";
import { scorePracticeAnswer } from "@/lib/dailyPractice/scorer";
import { isJavaDailyPracticeEnabled } from "@/lib/javaApi/config";
import { JavaApiNotSent } from "@/lib/javaApi/client";
import {
  javaCompleteDay,
  javaGetDay,
  javaOpenDay,
  type JavaDayResult,
  type JavaPracticeDay,
} from "@/lib/javaApi/dailyPracticeClient";
import {
  assignPracticeDay,
  completePracticeDay,
  ensureDailyPracticeIndexes,
  getPracticeDay,
  getReminderPref,
  getStreakDoc,
  listTopicTitles,
  setReminderPref,
  type PracticeDayDoc,
} from "@/lib/dailyPractice/store";
import type { DailyPracticeView, SubmitDailyPracticeResult } from "@/types/dailyPractice";

function toView(doc: PracticeDayDoc | JavaPracticeDay, streakDoc: StreakState | null, today: string): DailyPracticeView {
  const streak = displayStreak(streakDoc, today);
  return {
    day: doc.day,
    question: doc.question,
    topic: doc.topic,
    status: doc.status,
    ...(doc.status === "completed" ? { score: doc.score, feedback: doc.feedback } : {}),
    ...streak,
  };
}

/**
 * Runs a Java read when the switch is on and the config is valid. Returns null when Mongo must be used
 * (switch off, nothing sent, or any failure: reads and the idempotent `open` are safe to repeat on Mongo).
 */
async function readViaJava<T>(scope: string, userId: string, call: () => Promise<T>): Promise<{ value: T } | null> {
  if (!isJavaDailyPracticeEnabled()) return null;
  try {
    await ensureDailyPracticeIndexes();
    return { value: await call() };
  } catch (error) {
    if (!(error instanceof JavaApiNotSent)) logError(scope, error, { userId, step: "java-fallback" });
    return null;
  }
}

export async function getTodayPractice(): Promise<DailyPracticeView | null> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.dailyPractice.enabled) return null;
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return null;

    const today = istDayKey();
    const java = await readViaJava("action/getTodayPractice", userId, () => javaOpenDay(userId, today));
    if (java) return toView(java.value.doc, java.value.streak, today);

    const [existing, streakDoc] = await Promise.all([getPracticeDay(userId, today), getStreakDoc(userId)]);
    let doc = existing;
    if (!doc) {
      const [cv, titles, role] = await Promise.all([
        listCvTopicsForMatching(userId),
        listTopicTitles(userId),
        getLatestSessionRole(userId),
      ]);
      const pick = pickDailyQuestion({
        userId,
        day: today,
        cvTopics: cv.map((t) => t.title),
        topics: titles,
        role,
      });
      doc = await assignPracticeDay(userId, today, pick);
    }
    return toView(doc, streakDoc, today);
  } catch (error) {
    logError("action/getTodayPractice", error, { userId: logUserId });
    return null;
  }
}

export async function submitDailyPractice(answer: string): Promise<SubmitDailyPracticeResult> {
  const startedAt = Date.now();
  let logUserId: string | null = null;
  try {
    if (!featureFlags.dailyPractice.enabled) return { success: false, error: "Daily practice is turned off." };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Please sign in." };

    const trimmed = typeof answer === "string" ? answer.trim() : "";
    if (trimmed.length < MIN_ANSWER_LENGTH || trimmed.length > MAX_ANSWER_LENGTH) {
      return {
        success: false,
        error: `Write between ${MIN_ANSWER_LENGTH} and ${MAX_ANSWER_LENGTH} characters.`,
      };
    }

    const today = istDayKey();
    // Java read first (null: use Mongo). Once the read came from Java the completion goes to Java too.
    const java = await readViaJava<JavaDayResult | null>("action/submitDailyPractice", userId, () => javaGetDay(userId, today));
    const existing: PracticeDayDoc | JavaPracticeDay | null = java ? (java.value?.doc ?? null) : await getPracticeDay(userId, today);
    if (!existing) return { success: false, error: "Open today's question first." };
    if (existing.status === "completed") {
      const streakDoc = java ? (java.value?.streak ?? null) : await getStreakDoc(userId);
      return { success: true, view: toView(existing, streakDoc, today) };
    }

    await enforceAiUse(userId, "interview");
    const role = await getLatestSessionRole(userId);
    const scored = await scorePracticeAnswer(
      { question: existing.question, answer: trimmed, topic: existing.topic, role },
      { deadlineAt: aiDeadline(startedAt) }
    );

    if (java) {
      // One request, never retried. After it may have been sent there is no Mongo fallback (the outer catch
      // answers with the generic error); only "nothing was sent" falls through to Mongo below.
      let done: JavaDayResult | null | undefined;
      try {
        done = await javaCompleteDay(userId, today, { answer: trimmed, score: scored.score, feedback: scored.feedback });
      } catch (error) {
        if (!(error instanceof JavaApiNotSent)) throw error;
      }
      if (done === null) return { success: false, error: "Could not save your answer. Please try again." };
      if (done) {
        void trackEvent(userId, "daily_practice_answered");
        return { success: true, view: toView(done.doc, done.streak, today) };
      }
    }

    const won = await completePracticeDay(userId, today, { answer: trimmed, ...scored });
    const doc = won?.doc ?? (await getPracticeDay(userId, today));
    if (!doc) return { success: false, error: "Could not save your answer. Please try again." };
    void trackEvent(userId, "daily_practice_answered");
    return { success: true, view: toView(doc, await getStreakDoc(userId), today) };
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitActionResult(error);
    if (error instanceof AiBudgetError) return aiBudgetActionResult(error);
    logError("action/submitDailyPractice", error, { userId: logUserId });
    return { success: false, error: "Could not score your answer. Please try again." };
  }
}

export async function getPracticeReminderPref(): Promise<{ enabled: boolean }> {
  try {
    const userId = await getCurrentUserId();
    if (!userId) return { enabled: true };
    return { enabled: await getReminderPref(userId) };
  } catch (error) {
    logError("action/getPracticeReminderPref", error);
    return { enabled: true };
  }
}

export async function setPracticeReminderPref(enabled: boolean): Promise<{ success: boolean }> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId || typeof enabled !== "boolean") return { success: false };
    return { success: await setReminderPref(userId, enabled) };
  } catch (error) {
    logError("action/setPracticeReminderPref", error, { userId: logUserId });
    return { success: false };
  }
}
