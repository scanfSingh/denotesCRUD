"use server";

import { getCurrentUserId, getTopics } from "./actions";
import { logError } from "@/lib/logger";
import { AiLimitError, aiBudgetActionResult, aiLimitActionResult, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { aiDeadline } from "@/lib/ai/deadline";
import { LEARNING_PLAN_FAILED } from "@/lib/ai/messages";
import { featureFlags } from "@/lib/featureFlags";
import {
  getCompletedInterviewFeedbacks,
  getCompletedSessionScores,
  countCompletedSessions,
} from "@/lib/interview/store";
import { getAnswerScoresForUser } from "@/lib/interview/answerScoreStore";
import { aggregateProgress, matchUserTopics, normalizeTopicKey, getWeakThreshold } from "@/lib/interview/progress";
import { generateLearningInsights } from "@/lib/interview/insightsGenerator";
import { getUserInsights, saveUserInsights, setInsightItemDone } from "@/lib/interview/insightsStore";
import {
  buildWeakTopicInput,
  isPlanStale,
  mergeDoneState,
  normalizeLegacyItems,
  type PlanItem,
  type WeakTopicInput,
} from "@/lib/interview/learningPlan";

/**
 * Server actions behind the Learning Plan tab on /mock-interview.
 * Everything is scoped to the signed-in user and gated by the static
 * `interview.learningPlan` flag. The plan itself lives in the existing
 * `interviewInsights` collection.
 */

export interface LearningPlanItemView extends PlanItem {
  matchedTopic?: { id: string; title: string };
}

export interface LearningPlanView {
  overallSummary: string;
  topics: LearningPlanItemView[];
  basedOnSessionCount: number;
  generatedAt: string;
}

export interface MyLearningPlan {
  plan: LearningPlanView | null;
  completedSessionCount: number;
  stale: boolean;
}

const EMPTY_PLAN: MyLearningPlan = { plan: null, completedSessionCount: 0, stale: false };

async function attachUserTopics(items: PlanItem[]): Promise<LearningPlanItemView[]> {
  const weak = items.filter((i) => typeof i.averageScore === "number");
  if (weak.length === 0) return items;
  try {
    const userTopics = await getTopics();
    const matched = matchUserTopics(
      weak.map((i) => ({ topic: i.topic, averageScore: i.averageScore ?? 0, weakCount: 0 })),
      userTopics.map((t) => ({ id: String(t._id), title: t.title }))
    );
    const byKey = new Map(matched.map((m) => [normalizeTopicKey(m.topic), m.matchedTopic]));
    return items.map((i) => {
      const m = byKey.get(i.topicKey);
      return m ? { ...i, matchedTopic: m } : i;
    });
  } catch (error) {
    logError("action/attachUserTopics", error);
    return items;
  }
}

export async function getMyLearningPlan(): Promise<MyLearningPlan> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.interview.learningPlan) return EMPTY_PLAN;
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return EMPTY_PLAN;

    const [doc, completedSessionCount] = await Promise.all([
      getUserInsights(userId),
      countCompletedSessions(userId),
    ]);
    if (!doc) return { plan: null, completedSessionCount, stale: false };

    const topics = await attachUserTopics(normalizeLegacyItems(doc.topics));
    return {
      plan: {
        overallSummary: doc.overallSummary,
        topics,
        basedOnSessionCount: doc.basedOnSessionCount,
        generatedAt: doc.generatedAt.toISOString(),
      },
      completedSessionCount,
      stale: isPlanStale(completedSessionCount, doc.basedOnSessionCount),
    };
  } catch (error) {
    logError("action/getMyLearningPlan", error, { userId: logUserId });
    return EMPTY_PLAN;
  }
}

export type GenerateLearningPlanResult =
  | { success: true; plan: LearningPlanView; completedSessionCount: number; stale: false }
  | { success: false; error: string };

export async function generateMyLearningPlan(): Promise<GenerateLearningPlanResult> {
  const startedAt = Date.now();
  let logUserId: string | null = null;
  try {
    if (!featureFlags.interview.learningPlan) {
      return { success: false, error: "The learning plan is disabled" };
    }
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };

    const sessions = await getCompletedInterviewFeedbacks(userId);
    if (sessions.length === 0) {
      return { success: false, error: "Finish at least one interview first to get a learning plan." };
    }

    let weakTopics: WeakTopicInput[] = [];
    if (featureFlags.interview.progressTracking) {
      const [scores, answers] = await Promise.all([
        getCompletedSessionScores(userId),
        getAnswerScoresForUser(userId),
      ]);
      const view = aggregateProgress(scores, answers, getWeakThreshold());
      weakTopics = buildWeakTopicInput(view.suggestions, view.topics, answers);
    }

    await enforceAiUse(userId, "interview");
    const result = await generateLearningInsights(sessions, weakTopics, { deadlineAt: aiDeadline(startedAt) });
    const previous = await getUserInsights(userId);
    const topics = mergeDoneState(previous?.topics, result.topics);

    await saveUserInsights(userId, {
      overallSummary: result.overallSummary,
      topics,
      basedOnSessionCount: sessions.length,
    });

    return {
      success: true,
      plan: {
        overallSummary: result.overallSummary,
        topics: await attachUserTopics(normalizeLegacyItems(topics)),
        basedOnSessionCount: sessions.length,
        generatedAt: new Date().toISOString(),
      },
      completedSessionCount: sessions.length,
      stale: false,
    };
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitActionResult(error);
    if (error instanceof AiBudgetError) return aiBudgetActionResult(error);
    logError("action/generateMyLearningPlan", error, { userId: logUserId });
    return { success: false, error: LEARNING_PLAN_FAILED };
  }
}

export async function setLearningPlanItemDone(
  topicKey: string,
  done: boolean
): Promise<{ success: boolean; error?: string }> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.interview.learningPlan) {
      return { success: false, error: "The learning plan is disabled" };
    }
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };

    const key = normalizeTopicKey(topicKey);
    if (!key) return { success: false, error: "Unknown plan item" };

    const matched = await setInsightItemDone(userId, key, Boolean(done));
    return matched ? { success: true } : { success: false, error: "Plan item not found" };
  } catch (error) {
    logError("action/setLearningPlanItemDone", error, { userId: logUserId });
    return { success: false, error: "Failed to update the plan item" };
  }
}
