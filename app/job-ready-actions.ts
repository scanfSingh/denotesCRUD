"use server";

import { revalidatePath } from "next/cache";
import { getCurrentUserId } from "./actions";
import { featureFlags } from "@/lib/featureFlags";
import { logError, logger } from "@/lib/logger";
import { deleteUserResume } from "@/lib/interview/resumeStore";
import { scrubSessionResumeCopies } from "@/lib/interview/store";
import { countUneditedCvCleanup, deleteUneditedCvTopics, listCvTopics } from "@/lib/jobReady/cvTopicStore";
import {
  clearDismissedCvKeys,
  clearGeneration,
  setDismissed,
  setFeedbackAppendEnabled,
} from "@/lib/jobReady/stateStore";
import { isReadinessSummaryEnabled, isInterviewFeedbackEnabled } from "@/lib/jobReady/gates";
import { listCvTopicsForMatching } from "@/lib/jobReady/cvTopicStore";
import { getAnswerScoresForUser } from "@/lib/interview/answerScoreStore";
import { buildReadiness, DISABLED_READINESS, type ReadinessView } from "@/lib/jobReady/readiness";
import { isJobReadyEnabled, loadJobReadyView } from "@/lib/jobReady/view";
import { DISABLED_VIEW, type JobReadyView } from "@/lib/jobReady/types";

/**
 * Server actions behind the "Get job ready" card, the Profile CV section and
 * the mock interview banner. All are scoped to the signed-in user and gated
 * by the static `jobReady.cvOnboarding` flag (server-side checks use the env
 * flag, like the interview actions). Nothing here returns or logs CV text.
 */

export type { JobReadyView, ReadinessView };

const SCOPE_GET = "action/getJobReadyState";

/** Never includes CV text. Returns a disabled view when signed out or off. */
export async function getJobReadyState(): Promise<JobReadyView> {
  let logUserId: string | null = null;
  try {
    if (!isJobReadyEnabled()) return DISABLED_VIEW;
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return DISABLED_VIEW;
    return await loadJobReadyView(userId);
  } catch (error) {
    logError(SCOPE_GET, error, { userId: logUserId });
    throw new Error("Failed to load job ready state");
  }
}

async function setPromptDismissed(dismissed: boolean, scope: string): Promise<{ success: boolean; error?: string }> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.jobReady.cvOnboarding) return { success: false, error: "Disabled" };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };
    await setDismissed(userId, dismissed);
    return { success: true };
  } catch (error) {
    logError(scope, error, { userId: logUserId });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

export async function dismissCvPrompt() {
  return setPromptDismissed(true, "action/dismissCvPrompt");
}

export async function restoreCvPrompt() {
  return setPromptDismissed(false, "action/restoreCvPrompt");
}

/** What "Delete topics I haven't edited" would remove besides the CV topics. Numbers only. */
export async function getCvCleanupCounts(): Promise<
  { success: true; topics: number; kept: number; subtopics: number; notes: number } | { success: false; error: string }
> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.jobReady.cvOnboarding) return { success: false, error: "Disabled" };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };
    const { topics, kept, subtopics, notes } = await countUneditedCvCleanup(userId);
    return { success: true, topics, kept, subtopics, notes };
  } catch (error) {
    logError("action/getCvCleanupCounts", error, { userId: logUserId });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

export async function deleteMyCv(
  options: { deleteTopics?: boolean; scrubPastInterviews?: boolean } = {}
): Promise<{
  success: boolean;
  error?: string;
  removedTopics: number;
  keptTopics: number;
  scrubbedSessions: number;
}> {
  const empty = { removedTopics: 0, keptTopics: 0, scrubbedSessions: 0 };
  let logUserId: string | null = null;
  try {
    if (!featureFlags.jobReady.cvOnboarding) return { success: false, error: "Disabled", ...empty };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized", ...empty };

    const deleteTopics = options.deleteTopics === true;
    const scrub = options.scrubPastInterviews === true;

    await deleteUserResume(userId);
    await clearGeneration(userId);
    // Starting over: tombstones go too, so a fresh CV regenerates topics.
    await clearDismissedCvKeys(userId);

    let removedTopics = 0;
    let keptTopics = 0;
    if (deleteTopics) {
      const result = await deleteUneditedCvTopics(userId);
      removedTopics = result.removed;
      keptTopics = result.kept;
    } else {
      keptTopics = (await listCvTopics(userId)).length;
    }

    const scrubbedSessions = scrub ? await scrubSessionResumeCopies(userId) : 0;

    logger.info("action/deleteMyCv", "CV deleted", {
      userId,
      removedTopics,
      keptTopics,
      scrubbedSessions,
      scrubPastInterviews: scrub,
    });
    revalidatePath("/topics");
    revalidatePath("/");
    return { success: true, removedTopics, keptTopics, scrubbedSessions };
  } catch (error) {
    logError("action/deleteMyCv", error, { userId: logUserId });
    return { success: false, error: "Failed to delete your CV. Please try again.", ...empty };
  }
}

export async function restoreSkippedCvTopics(): Promise<{ success: boolean; error?: string; cleared: number }> {
  let logUserId: string | null = null;
  try {
    if (!featureFlags.jobReady.cvOnboarding) return { success: false, error: "Disabled", cleared: 0 };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized", cleared: 0 };
    const cleared = await clearDismissedCvKeys(userId);
    return { success: true, cleared };
  } catch (error) {
    logError("action/restoreSkippedCvTopics", error, { userId: logUserId });
    return { success: false, error: "Something went wrong. Please try again.", cleared: 0 };
  }
}

/**
 * Client-safe readiness view from the user's CV topics and recent answer
 * scores. Disabled view when signed out or the flag/dependencies are off.
 * Never returns answers, questions or CV text.
 */
export async function getReadinessSummary(): Promise<ReadinessView> {
  let logUserId: string | null = null;
  try {
    if (!isReadinessSummaryEnabled()) return DISABLED_READINESS;
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return DISABLED_READINESS;

    const [cvTopics, answers] = await Promise.all([
      listCvTopicsForMatching(userId),
      getAnswerScoresForUser(userId),
    ]);
    return buildReadiness(cvTopics, answers);
  } catch (error) {
    logError("action/getReadinessSummary", error, { userId: logUserId });
    throw new Error("Failed to load your readiness summary");
  }
}

export async function setInterviewFeedbackAppend(enabled: boolean): Promise<{ success: boolean; error?: string }> {
  let logUserId: string | null = null;
  try {
    if (!isInterviewFeedbackEnabled()) return { success: false, error: "Disabled" };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };
    await setFeedbackAppendEnabled(userId, enabled === true);
    return { success: true };
  } catch (error) {
    logError("action/setInterviewFeedbackAppend", error, { userId: logUserId });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}
