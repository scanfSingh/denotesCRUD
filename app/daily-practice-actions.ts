"use server";

import { getCurrentUserId, getTopics } from "./actions";
import { logError } from "@/lib/logger";
import { trackEvent } from "@/lib/analytics/events";
import { AiLimitError, aiBudgetActionResult, aiLimitActionResult, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { featureFlags } from "@/lib/featureFlags";
import { listCvTopicsForMatching } from "@/lib/jobReady/cvTopicStore";
import { listInterviewSessions } from "@/lib/interview/store";
import { istDayKey } from "@/lib/dailyPractice/istDay";
import { displayStreak } from "@/lib/dailyPractice/streak";
import { pickDailyQuestion } from "@/lib/dailyPractice/questions";
import { MAX_ANSWER_LENGTH, MIN_ANSWER_LENGTH } from "@/lib/dailyPractice/limits";
import { scorePracticeAnswer } from "@/lib/dailyPractice/scorer";
import {
  assignPracticeDay,
  completePracticeDay,
  getPracticeDay,
  getReminderPref,
  getStreakDoc,
  setReminderPref,
  type PracticeDayDoc,
} from "@/lib/dailyPractice/store";
import type { DailyPracticeView, SubmitDailyPracticeResult } from "@/types/dailyPractice";

async function toView(doc: PracticeDayDoc, userId: string, today: string): Promise<DailyPracticeView> {
  const streak = displayStreak(await getStreakDoc(userId), today);
  return {
    day: doc.day,
    question: doc.question,
    topic: doc.topic,
    status: doc.status,
    ...(doc.status === "completed" ? { score: doc.score, feedback: doc.feedback } : {}),
    ...streak,
  };
}

async function latestRole(userId: string): Promise<string | null> {
  const [latest] = await listInterviewSessions(userId, 1);
  return latest?.role || null;
}

export async function getTodayPractice(): Promise<DailyPracticeView | null> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.dailyPractice.enabled) return null;
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return null;

    const today = istDayKey();
    let doc = await getPracticeDay(userId, today);
    if (!doc) {
      const [cv, own, role] = await Promise.all([
        listCvTopicsForMatching(userId),
        getTopics(),
        latestRole(userId),
      ]);
      const pick = pickDailyQuestion({
        userId,
        day: today,
        cvTopics: cv.map((t) => t.title),
        topics: own.map((t) => t.title),
        role,
      });
      doc = await assignPracticeDay(userId, today, pick);
    }
    return await toView(doc, userId, today);
  } catch (error) {
    logError("action/getTodayPractice", error, { userId: logUserId });
    return null;
  }
}

export async function submitDailyPractice(answer: string): Promise<SubmitDailyPracticeResult> {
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
    const existing = await getPracticeDay(userId, today);
    if (!existing) return { success: false, error: "Open today's question first." };
    if (existing.status === "completed") {
      return { success: true, view: await toView(existing, userId, today) };
    }

    await enforceAiUse(userId, "interview");
    const scored = await scorePracticeAnswer({
      question: existing.question,
      answer: trimmed,
      topic: existing.topic,
      role: await latestRole(userId),
    });

    const won = await completePracticeDay(userId, today, { answer: trimmed, ...scored });
    const doc = won?.doc ?? (await getPracticeDay(userId, today));
    if (!doc) return { success: false, error: "Could not save your answer. Please try again." };
    void trackEvent(userId, "daily_practice_answered");
    return { success: true, view: await toView(doc, userId, today) };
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
