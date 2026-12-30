"use server";

import { getCurrentUserId, getTopics, createTopic } from "./actions";
import { logError } from "@/lib/logger";
import { AiLimitError, aiBudgetActionResult, aiLimitActionResult, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { aiDeadline } from "@/lib/ai/deadline";
import { AiUnavailableError, generateJsonText } from "@/lib/jobReady/llm";
import { isJobMatchEnabled } from "@/lib/jobMatch/gates";
import { validateJd } from "@/lib/jobMatch/validate";
import { EXTRACT_SYSTEM, buildExtractUser, parseExtraction } from "@/lib/jobMatch/extract";
import { computeMatch, type MatchCvTopic } from "@/lib/jobMatch/compute";
import { getJobMatch, saveJobMatch } from "@/lib/jobMatch/store";
import { MAX_GAP_TOPICS, type JobMatchResult, type JobMatchSummary } from "@/lib/jobMatch/types";
import { getWeakThreshold, normalizeTopicKey } from "@/lib/interview/progress";
import { listCvTopicsForMatching } from "@/lib/jobReady/cvTopicStore";
import { getAnswerScoresForUser } from "@/lib/interview/answerScoreStore";
import { computeCvStats } from "@/lib/jobReady/readiness";

/**
 * Job match actions. The raw job description is validated, sent to the model once and
 * dropped: it is never stored or logged. Only the extracted summary is saved.
 */

async function loadCvTopics(userId: string): Promise<MatchCvTopic[]> {
  try {
    const cvTopics = await listCvTopicsForMatching(userId);
    if (cvTopics.length === 0) return [];
    const answers = await getAnswerScoresForUser(userId);
    const stats = computeCvStats(cvTopics, answers, getWeakThreshold());
    return stats.topics.map((t) => ({
      title: t.title,
      averageScore: t.answerCount > 0 ? (stats.rawAverages.get(t.cvKey) ?? t.averageScore) : null,
    }));
  } catch (error) {
    logError("action/analyzeJobDescription", error, { operation: "load-cv-topics" });
    return [];
  }
}

export async function analyzeJobDescription(jd: string): Promise<JobMatchResult> {
  const startedAt = Date.now();
  let logUserId: string | null = null;
  try {
    if (!isJobMatchEnabled()) return { success: false, error: "Disabled" };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };

    const checked = validateJd(jd);
    if (!checked.ok) return { success: false, error: checked.error };

    await enforceAiUse(userId, "cv");

    let raw: string;
    try {
      raw = await generateJsonText(EXTRACT_SYSTEM, buildExtractUser(checked.value), {
        deadlineAt: aiDeadline(startedAt),
      });
    } catch (error) {
      if (error instanceof AiBudgetError) return aiBudgetActionResult(error);
      if (error instanceof AiUnavailableError) {
        return { success: false, error: "The AI service is unavailable right now. Please try again later." };
      }
      throw error;
    }

    const parsed = parseExtraction(raw);
    if (!parsed.ok) return { success: false, error: parsed.error };

    const [cvTopics, topics] = await Promise.all([loadCvTopics(userId), getTopics()]);
    const { matched, gaps } = computeMatch(parsed.value, cvTopics, topics, getWeakThreshold());
    const result = await saveJobMatch(userId, {
      role: parsed.value.role,
      level: parsed.value.level,
      requiredSkills: parsed.value.requiredSkills,
      matched,
      gaps,
      plan: parsed.value.plan,
    });
    return { success: true, result };
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitActionResult(error);
    if (error instanceof AiBudgetError) return aiBudgetActionResult(error);
    logError("action/analyzeJobDescription", error, { userId: logUserId });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

export async function getLatestJobMatch(): Promise<JobMatchSummary | null> {
  let logUserId: string | null = null;
  try {
    if (!isJobMatchEnabled()) return null;
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return null;
    return await getJobMatch(userId);
  } catch (error) {
    logError("action/getLatestJobMatch", error, { userId: logUserId });
    return null;
  }
}

export async function addJobMatchGapsAsTopics(): Promise<
  { success: true; added: number; skipped: number } | { success: false; error: string }
> {
  let logUserId: string | null = null;
  try {
    if (!isJobMatchEnabled()) return { success: false, error: "Disabled" };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };

    const saved = await getJobMatch(userId);
    if (!saved || saved.gaps.length === 0) return { success: false, error: "No gaps to add." };

    const existing = new Set((await getTopics()).map((t) => normalizeTopicKey(t.title)));
    let added = 0;
    let skipped = 0;
    for (const gap of saved.gaps.slice(0, MAX_GAP_TOPICS)) {
      const key = normalizeTopicKey(gap.skill);
      if (!key || existing.has(key)) {
        skipped += 1;
        continue;
      }
      const formData = new FormData();
      formData.set("title", gap.skill);
      formData.set("description", "");
      const res = await createTopic(formData);
      if (res.success) {
        added += 1;
        existing.add(key);
      } else {
        skipped += 1;
      }
    }
    return { success: true, added, skipped };
  } catch (error) {
    logError("action/addJobMatchGapsAsTopics", error, { userId: logUserId });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}
