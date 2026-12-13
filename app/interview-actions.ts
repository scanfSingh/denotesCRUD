"use server";

import { getCurrentUserId } from "./actions";
import { logError } from "@/lib/logger";
import { AiLimitError, aiBudgetActionResult, aiLimitActionResult, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { generateAnswerFeedback, generateInterviewTurn, type InterviewTurn } from "@/lib/interview/generator";
import {
  getInterviewSession,
  appendQuestion,
  answerLastTurn,
  completeInterviewSession,
  completeInterviewWithoutFeedback,
  listInterviewSessions,
  isInterviewTimeUp,
  getCompletedInterviewFeedbacks,
  recordTurnFeedback,
  setTurnBest,
  type InterviewFeedback,
  type InterviewSessionDoc,
} from "@/lib/interview/store";
import {
  DEFAULT_MODE,
  DEFAULT_ROUND,
  levelTrend,
  nextLevel,
  normalizeSessionSettings,
  parseLevel,
  type AnswerFeedback,
  type InterviewLevel,
  type InterviewMode,
  type InterviewRound,
  type LevelTrend,
  type SessionSettings,
} from "@/lib/interview/rounds";
import { countAnsweredTurns, isValidSessionId, toInterviewDetail } from "@/lib/interview/sessionView";
import { interviewConfig } from "@/lib/interview/config";
import { featureFlags } from "@/lib/featureFlags";
import { isRoundsPracticeEnabled } from "@/lib/interview/roundsFlag";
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
  turns: InterviewTurn[],
  mode: InterviewMode = DEFAULT_MODE
): Promise<void> {
  if (!featureFlags.interview.progressTracking) return;
  try {
    let scores = sanitizeAnswerScores(rawScores, turns);
    if (scores.length === 0) return;
    if (mode === "practice") {
      // The stored per-question record is the best attempt's score.
      scores = scores.map((s) => {
        const best = turns[s.turnIndex]?.bestScore;
        return typeof best === "number" ? { ...s, score: best } : s;
      });
    }
    // Real is the store's default, so only practice sessions pass the mode.
    if (mode === "practice") await saveAnswerScores(userId, sessionId, scores, mode);
    else await saveAnswerScores(userId, sessionId, scores);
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

/** Round/mode/adaptive of a session; forced to the defaults while the flag is off. */
function sessionSettings(
  doc: Pick<InterviewSessionDoc, "round" | "mode" | "adaptive">,
  roundsOn: boolean
): SessionSettings {
  if (!roundsOn) {
    return { round: DEFAULT_ROUND, mode: DEFAULT_MODE, adaptive: false };
  }
  return normalizeSessionSettings(doc);
}

export type InterviewStepResult =
  | {
      success: true;
      done: false;
      question: string;
      /** Practice mode only: null when the model gave no usable feedback. */
      feedback?: AnswerFeedback | null;
      /** Practice + adaptive only: level of the answered question, and how the next one moves. */
      level?: InterviewLevel;
      levelTrend?: LevelTrend;
      nextLevel?: InterviewLevel;
    }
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

    const roundsOn = await isRoundsPracticeEnabled();
    const settings = sessionSettings(doc, roundsOn);
    const practice = settings.mode === "practice";
    const lastTurn = doc.turns[doc.turns.length - 1];
    const currentLevel: InterviewLevel = parseLevel(lastTurn?.level) ?? doc.difficulty;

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
        difficulty: settings.adaptive ? currentLevel : doc.difficulty,
        turns,
        cvTopics: doc.cvTopicTitles,
        ...(roundsOn ? settings : {}),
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
      await persistAnswerScores(userId, sessionId, result.answerScores, turns, settings.mode);
      await appendFeedbackToCvTopics(userId, sessionId);
      return { success: true, done: true, feedback };
    }

    if (!practice) {
      // Real + adaptive: the model's hidden score only moves the level; it is
      // never stored as an answer score or returned to the client.
      if (settings.adaptive) {
        const hidden = typeof result.lastScore === "number" ? result.lastScore : null;
        const next = hidden === null ? currentLevel : nextLevel(currentLevel, hidden);
        await appendQuestion(sessionId, result.question, next);
        return { success: true, done: false, question: result.question };
      }
      await appendQuestion(sessionId, result.question);
      return { success: true, done: false, question: result.question };
    }

    // Practice: feedback and the next question came from this one call.
    const answerFeedback = result.feedback ?? null;
    const turnIndex = turns.length - 1;
    await recordTurnFeedback(sessionId, turnIndex, answerFeedback, 1);
    if (answerFeedback) await setTurnBest(sessionId, turnIndex, answerFeedback.score);
    const next: InterviewLevel =
      settings.adaptive && answerFeedback ? nextLevel(currentLevel, answerFeedback.score) : currentLevel;
    await appendQuestion(sessionId, result.question, settings.adaptive ? next : undefined);
    return {
      success: true,
      done: false,
      question: result.question,
      feedback: answerFeedback,
      ...(settings.adaptive
        ? {
            level: currentLevel,
            nextLevel: next,
            levelTrend: answerFeedback ? levelTrend(currentLevel, answerFeedback.score) : ("same" as LevelTrend),
          }
        : {}),
    };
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

export type RetryInterviewResult =
  | { success: true; feedback: AnswerFeedback | null; bestScore: number | null }
  | { success: false; error: string };

/**
 * Practice mode only: re-answer the question that was just answered and get
 * feedback on the new attempt (one feedback-only AI call, no new question).
 * The best score across attempts is the one kept for the question.
 */
export async function retryInterviewAnswer(
  sessionId: string,
  answer: string
): Promise<RetryInterviewResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };
    if (!isValidSessionId(sessionId)) return { success: false, error: "Interview not found" };

    const trimmed = answer.trim();
    if (!trimmed) return { success: false, error: "Enter an answer first" };

    const doc = await getInterviewSession(sessionId, userId);
    if (!doc) return { success: false, error: "Interview not found" };
    if (doc.status === "completed") return { success: false, error: "This interview already ended" };
    if (doc.status !== "in_progress") return { success: false, error: "This interview already ended" };
    if (isInterviewTimeUp(doc)) return { success: false, error: "Time is up" };
    const settings = sessionSettings(doc, await isRoundsPracticeEnabled());
    if (settings.mode !== "practice") {
      return { success: false, error: "Retry is only available in practice mode" };
    }

    // The retried question is the most recently answered one; the next
    // question has already been appended after it and is still unanswered.
    const turnIndex = doc.turns.length - 2;
    const target = doc.turns[turnIndex];
    if (!target || !target.answer || doc.turns[doc.turns.length - 1].answer) {
      return { success: false, error: "Nothing to retry" };
    }

    await enforceAiUse(userId, "interview");

    const { feedback } = await generateAnswerFeedback(target.question, trimmed, settings.round);
    const attempts = (target.attempts ?? 1) + 1;
    const previousBest = typeof target.bestScore === "number" ? target.bestScore : null;

    if (!feedback) {
      return { success: true, feedback: null, bestScore: previousBest };
    }

    await recordTurnFeedback(sessionId, turnIndex, feedback, attempts);
    const isNewBest = previousBest === null || feedback.score > previousBest;
    const bestScore = isNewBest ? feedback.score : (previousBest as number);
    // The stored answer follows the best attempt so it matches the stored score.
    if (isNewBest) await setTurnBest(sessionId, turnIndex, bestScore, trimmed);
    return { success: true, feedback, bestScore };
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitActionResult(error);
    if (error instanceof AiBudgetError) return aiBudgetActionResult(error);
    logError("action/retryInterviewAnswer", error, { userId: logUserId });
    return {
      success: false,
      error: error instanceof Error ? error.message : "Failed to get feedback",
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
    const roundsOn = await isRoundsPracticeEnabled();
    const endSettings = sessionSettings(doc, roundsOn);
    const result = await generateInterviewTurn(
      {
        resumeText: doc.resumeText,
        skills: doc.skills,
        role: doc.role,
        difficulty: doc.difficulty,
        turns: answeredTurns,
        cvTopics: doc.cvTopicTitles,
        ...(roundsOn ? endSettings : {}),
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
      await persistAnswerScores(userId, sessionId, result.answerScores, answeredTurns, endSettings.mode);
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
  round: InterviewRound;
  mode: InterviewMode;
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
    ...(({ round, mode }) => ({ round, mode }))(normalizeSessionSettings(d)),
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
  round: InterviewRound;
  mode: InterviewMode;
  turns: { question: string; answer?: string; bestScore?: number }[];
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
