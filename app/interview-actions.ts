"use server";

import { getCurrentUserId } from "./actions";
import { logError } from "@/lib/logger";
import { AiLimitError, aiBudgetActionResult, aiLimitActionResult, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { generateInterviewTurn, type InterviewTurn } from "@/lib/interview/generator";
import {
  getInterviewSession,
  appendQuestion,
  answerLastTurn,
  completeInterviewSession,
  completeInterviewWithoutFeedback,
  listInterviewSessions,
  isInterviewTimeUp,
  getCompletedInterviewFeedbacks,
  type InterviewFeedback,
} from "@/lib/interview/store";
import { countAnsweredTurns, isValidSessionId, toInterviewDetail } from "@/lib/interview/sessionView";
import { interviewConfig } from "@/lib/interview/config";
import { featureFlags } from "@/lib/featureFlags";
import { sanitizeAnswerScores } from "@/lib/interview/progress";
import { saveAnswerScores } from "@/lib/interview/answerScoreStore";
import { appendInterviewFeedback } from "@/lib/jobReady/feedbackStore";
import { generateLearningInsights } from "@/lib/interview/insightsGenerator";
import { getUserInsights, saveUserInsights, type LearningTopic } from "@/lib/interview/insightsStore";

/**
 * Server actions backing the /mock-interview page. Resume upload +
 * session creation is a plain route (app/api/interview/start) since it
 * needs multipart/form-data; everything after that - submitting an
 * answer, ending early, listing past interviews - is a normal action.
 */

/** Stores per-answer scores for a just-completed session. Flag-gated and
 * failure-tolerant: a problem here must never affect the interview result. */
async function persistAnswerScores(
  userId: string,
  sessionId: string,
  rawScores: unknown,
  turns: InterviewTurn[]
): Promise<void> {
  if (!featureFlags.interview.progressTracking) return;
  try {
    const scores = sanitizeAnswerScores(rawScores, turns);
    if (scores.length === 0) return;
    await saveAnswerScores(userId, sessionId, scores);
  } catch (error) {
    logError("action/persistAnswerScores", error, { userId, sessionId });
  }
}

/** Adds the session's feedback to the user's CV topic pages. Never throws:
 * a problem here must not change the interview result. */
async function appendFeedbackToCvTopics(userId: string, sessionId: string): Promise<void> {
  try {
    await appendInterviewFeedback(userId, sessionId);
  } catch (error) {
    logError("action/appendInterviewFeedback", error, { userId, sessionId });
  }
}

export type InterviewStepResult =
  | { success: true; done: false; question: string }
  | { success: true; done: true; feedback: InterviewFeedback }
  | { success: false; error: string };

export async function submitInterviewAnswer(
  sessionId: string,
  answer: string
): Promise<InterviewStepResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };

    const trimmed = answer.trim();
    if (!trimmed) return { success: false, error: "Enter an answer first" };

    const doc = await getInterviewSession(sessionId, userId);
    if (!doc) return { success: false, error: "Interview not found" };
    if (doc.status === "completed") return { success: false, error: "This interview already ended" };

    await enforceAiUse(userId, "interview");

    await answerLastTurn(sessionId, trimmed);

    const turns: InterviewTurn[] = [
      ...doc.turns.slice(0, -1),
      { ...doc.turns[doc.turns.length - 1], answer: trimmed },
    ];
    // Whichever comes first: the candidate's chosen duration running out,
    // or the defensive turn-count ceiling.
    const isFinal = turns.length >= interviewConfig.maxTurns || isInterviewTimeUp(doc);

    const result = await generateInterviewTurn(
      {
        resumeText: doc.resumeText,
        skills: doc.skills,
        role: doc.role,
        difficulty: doc.difficulty,
        turns,
        cvTopics: doc.cvTopicTitles,
      },
      isFinal
    );

    if (result.type === "feedback") {
      const feedback: InterviewFeedback = {
        summary: result.summary,
        strengths: result.strengths,
        improvements: result.improvements,
        score: result.score,
      };
      await completeInterviewSession(sessionId, feedback);
      await persistAnswerScores(userId, sessionId, result.answerScores, turns);
      await appendFeedbackToCvTopics(userId, sessionId);
      return { success: true, done: true, feedback };
    }

    await appendQuestion(sessionId, result.question);
    return { success: true, done: false, question: result.question };
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitActionResult(error);
    if (error instanceof AiBudgetError) return aiBudgetActionResult(error);
    logError("action/submitInterviewAnswer", error, { userId: logUserId });
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to continue the interview",
    };
  }
}

export type EndInterviewResult =
  | { success: true; feedback: InterviewFeedback; noAnswers?: false }
  | { success: true; noAnswers: true }
  | { success: false; error: string };

export async function endInterviewEarly(sessionId: string): Promise<EndInterviewResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };

    const doc = await getInterviewSession(sessionId, userId);
    if (!doc) return { success: false, error: "Interview not found" };
    if (doc.status === "completed") {
      if (doc.feedback) return { success: true, feedback: doc.feedback };
      return doc.endedWithoutAnswers
        ? { success: true, noAnswers: true }
        : { success: false, error: "This interview already ended" };
    }

    // Drop a trailing unanswered question so the model evaluates only
    // what was actually answered.
    const answeredTurns = doc.turns.filter((t) => t.answer);
    if (countAnsweredTurns(doc.turns) === 0) {
      await completeInterviewWithoutFeedback(sessionId);
      return { success: true, noAnswers: true };
    }
    await enforceAiUse(userId, "interview");
    const result = await generateInterviewTurn(
      {
        resumeText: doc.resumeText,
        skills: doc.skills,
        role: doc.role,
        difficulty: doc.difficulty,
        turns: answeredTurns,
        cvTopics: doc.cvTopicTitles,
      },
      true
    );

    const feedback: InterviewFeedback =
      result.type === "feedback"
        ? {
            summary: result.summary,
            strengths: result.strengths,
            improvements: result.improvements,
            score: result.score,
          }
        : { summary: "Interview ended early.", strengths: [], improvements: [], score: 0 };

    await completeInterviewSession(sessionId, feedback);
    if (result.type === "feedback") {
      await persistAnswerScores(userId, sessionId, result.answerScores, answeredTurns);
      await appendFeedbackToCvTopics(userId, sessionId);
    }
    return { success: true, feedback };
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitActionResult(error);
    if (error instanceof AiBudgetError) return aiBudgetActionResult(error);
    logError("action/endInterviewEarly", error, { userId: logUserId });
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to end the interview",
    };
  }
}

export interface InterviewSummary {
  id: string;
  role: string;
  difficulty: string;
  durationMinutes: number;
  status: "in_progress" | "completed";
  score?: number;
  endedWithoutAnswers?: boolean;
  createdAt: string;
}

export async function getMyInterviewSessions(): Promise<InterviewSummary[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];

  const docs = await listInterviewSessions(userId);
  return docs.map((d) => ({
    id: d._id.toString(),
    role: d.role,
    difficulty: d.difficulty,
    durationMinutes: d.durationMinutes,
    status: d.status,
    score: d.feedback?.score,
    endedWithoutAnswers: d.endedWithoutAnswers,
    createdAt: d.createdAt.toISOString(),
  }));
}

export interface InterviewDetail {
  id: string;
  role: string;
  difficulty: string;
  durationMinutes: number;
  createdAt: string;
  completedAt?: string;
  feedback: InterviewFeedback;
  turns: { question: string; answer?: string }[];
}

/** Full detail of one of the signed-in user's completed interviews, or
 * null if unauthenticated, invalid id, not owned, not completed, or
 * without feedback. Never includes resume text. */
export async function getMyInterviewDetail(sessionId: string): Promise<InterviewDetail | null> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return null;
    if (!isValidSessionId(sessionId)) return null;

    const doc = await getInterviewSession(sessionId, userId);
    if (!doc || doc.status !== "completed" || !doc.feedback) return null;
    return toInterviewDetail({ ...doc, feedback: doc.feedback });
  } catch (error) {
    logError("action/getMyInterviewDetail", error, { userId: logUserId });
    return null;
  }
}

export interface LearningInsightsSummary {
  overallSummary: string;
  topics: LearningTopic[];
  basedOnSessionCount: number;
  generatedAt: string;
}

/** The cached learning plan, if one has been generated before - doesn't
 * call the LLM, just reads whatever's saved. */
export async function getLearningInsights(): Promise<LearningInsightsSummary | null> {
  const userId = await getCurrentUserId();
  if (!userId) return null;

  const doc = await getUserInsights(userId);
  if (!doc) return null;

  return {
    overallSummary: doc.overallSummary,
    topics: doc.topics,
    basedOnSessionCount: doc.basedOnSessionCount,
    generatedAt: doc.generatedAt.toISOString(),
  };
}

export type GenerateInsightsResult =
  | { success: true; insights: LearningInsightsSummary }
  | { success: false; error: string };

/** (Re)generates the cumulative learning plan from every completed
 * interview's feedback, and saves it as the user's current plan. */
export async function generateMyLearningInsights(): Promise<GenerateInsightsResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };

    const sessions = await getCompletedInterviewFeedbacks(userId);
    if (sessions.length === 0) {
      return { success: false, error: "Finish at least one interview first to get a learning plan." };
    }

    await enforceAiUse(userId, "interview");
    const result = await generateLearningInsights(sessions);
    await saveUserInsights(userId, {
      overallSummary: result.overallSummary,
      topics: result.topics,
      basedOnSessionCount: sessions.length,
    });

    return {
      success: true,
      insights: {
        overallSummary: result.overallSummary,
        topics: result.topics,
        basedOnSessionCount: sessions.length,
        generatedAt: new Date().toISOString(),
      },
    };
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitActionResult(error);
    if (error instanceof AiBudgetError) return aiBudgetActionResult(error);
    logError("action/generateMyLearningInsights", error, { userId: logUserId });
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to generate your learning plan",
    };
  }
}
