"use server";

import { getCurrentUserId, getTopics } from "./actions";
import { logError } from "@/lib/logger";
import { AiLimitError, aiBudgetActionResult, aiLimitActionResult, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { aiDeadline } from "@/lib/ai/deadline";
import { REVISION_TIP_FAILED } from "@/lib/ai/messages";
import { featureFlags } from "@/lib/featureFlags";
import { getCompletedSessionScores } from "@/lib/interview/store";
import { getAnswerScoresForUser, getAnswerScoresForTopic } from "@/lib/interview/answerScoreStore";
import {
  aggregateProgress,
  matchUserTopics,
  normalizeTopicKey,
  getWeakThreshold,
  EMPTY_PROGRESS,
  MAX_TOPIC_LENGTH,
  type ProgressView,
} from "@/lib/interview/progress";
import { isInterviewFeedbackEnabled } from "@/lib/jobReady/gates";
import { listCvTopicsForMatching } from "@/lib/jobReady/cvTopicStore";
import { computeCvStats } from "@/lib/jobReady/readiness";
import { generateRevisionTip } from "@/lib/interview/revisionTipGenerator";

/**
 * Server actions behind the Progress tab on /mock-interview. Everything
 * is scoped to the signed-in user and gated by the static
 * `interview.progressTracking` flag (server-side checks use the env
 * flag, like the other interview actions).
 */

export type { ProgressView };

export async function getMyInterviewProgress(): Promise<ProgressView> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.interview.progressTracking) return EMPTY_PROGRESS;
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return EMPTY_PROGRESS;

    const [sessions, answers, userTopics] = await Promise.all([
      getCompletedSessionScores(userId),
      getAnswerScoresForUser(userId),
      getTopics(),
    ]);

    const view = aggregateProgress(sessions, answers, getWeakThreshold());
    const suggestions = matchUserTopics(
      view.suggestions,
      userTopics.map((t) => ({ id: String(t._id), title: t.title }))
    );
    if (!isInterviewFeedbackEnabled()) return { ...view, suggestions };

    // Per-CV-topic scores: same recent window and threshold as above.
    const cvTopics = await listCvTopicsForMatching(userId);
    const cv = computeCvStats(cvTopics, answers, getWeakThreshold());
    return { ...view, suggestions, cvTopics: cv.topics, otherTopics: cv.otherTopics };
  } catch (error) {
    logError("action/getMyInterviewProgress", error, { userId: logUserId });
    return EMPTY_PROGRESS;
  }
}

export type RevisionTipResult =
  | { success: true; tip: string }
  | { success: false; error: string };

export async function getMyRevisionTip(topic: string): Promise<RevisionTipResult> {
  const startedAt = Date.now();
  let logUserId: string | null = null;
  try {
    if (!featureFlags.interview.progressTracking) {
      return { success: false, error: "Progress tracking is disabled" };
    }
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };

    const label = String(topic ?? "").trim().slice(0, MAX_TOPIC_LENGTH);
    const key = normalizeTopicKey(label);
    if (!key) return { success: false, error: "Choose a topic first" };

    const answers = await getAnswerScoresForTopic(userId, key);
    if (answers.length === 0) return { success: false, error: "No answers found for that topic" };

    const threshold = getWeakThreshold();
    const weak = answers.filter((a) => a.score < threshold);
    const used = (weak.length > 0 ? weak : answers).slice(0, 5);

    await enforceAiUse(userId, "interview");
    const tip = await generateRevisionTip(
      {
        topic: answers[0].topic,
        weakAnswers: used.map((a) => ({ question: a.question, answer: a.answer, score: a.score })),
      },
      { deadlineAt: aiDeadline(startedAt) }
    );
    return { success: true, tip };
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitActionResult(error);
    if (error instanceof AiBudgetError) return aiBudgetActionResult(error);
    logError("action/getMyRevisionTip", error, { userId: logUserId });
    return { success: false, error: REVISION_TIP_FAILED };
  }
}
