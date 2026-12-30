"use server";

import { randomUUID } from "crypto";
import { getCurrentUserId } from "./actions";
import { logError } from "@/lib/logger";
import { AiLimitError, aiBudgetActionResult, aiLimitActionResult, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { aiDeadline } from "@/lib/ai/deadline";
import { LEARNING_PLAN_FAILED } from "@/lib/ai/messages";
import { generateAnswerFeedback, generateInterviewTurn } from "@/lib/interview/generator";
import { finishInterview } from "@/lib/interview/finish";
import { AI_DEADLINE_MS } from "@/lib/interview/finishConfig";
import {
  MAX_ANSWER_CHARS,
  MESSAGES,
  answerTooLong,
  noMoreQuestions,
  questionBudget,
  questionFailed,
  questionLimit,
  retryBudget,
  retryLimit,
  scoringFailed,
  timeUpForInterview,
} from "@/lib/interview/messages";
import {
  appendNextQuestion,
  claimQuestion,
  closeWithoutAnswers,
  getInterviewSession,
  hasLiveClaim,
  listInterviewSessions,
  isInterviewTimeUp,
  getCompletedInterviewFeedbacks,
  releaseQuestion,
  remainingMs,
  saveAnswer,
  saveRetry,
  type InterviewFeedback,
  type InterviewSessionDoc,
  type Session,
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
import { withAnswerScores } from "@/lib/interview/reportScores";
import {
  countAnsweredTurns,
  isValidSessionId,
  toInterviewDetail,
  toSavedTurns,
  type InterviewDetailView,
} from "@/lib/interview/sessionView";
import { interviewConfig } from "@/lib/interview/config";
import { isRoundsPracticeEnabled } from "@/lib/interview/roundsFlag";
import { isGivenRole } from "@/lib/interview/setupPrefill";
import { generateLearningInsights } from "@/lib/interview/insightsGenerator";
import { getUserInsights, saveUserInsights, type LearningTopic } from "@/lib/interview/insightsStore";
import type { AnswerInput, InterviewFailure, InterviewFailureCode, SavedTurn } from "@/types/interview";

/**
 * Server actions backing the /mock-interview page. Resume upload +
 * session creation is a plain route (app/api/interview/start) since it
 * needs multipart/form-data; everything after that - submitting an
 * answer, continuing, ending early, listing past interviews - is a normal action.
 */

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

function fail(
  code: InterviewFailureCode,
  error: string,
  extra: Pick<InterviewFailure, "stage" | "answerSaved" | "answeredCount"> = {}
): InterviewFailure {
  return { success: false, error, code, ...extra };
}

const MAX_TURN_INDEX = 999;

/** Checks what the client sent. A plain string comes from a page loaded before answers named their question. */
function readAnswer(sessionId: unknown, answer: unknown): { text: string; turnIndex?: number } | InterviewFailure {
  if (!isValidSessionId(sessionId)) return fail("NOT_FOUND", MESSAGES.notFound);
  const input = typeof answer === "object" && answer !== null ? (answer as Partial<AnswerInput>) : { text: answer };
  const text = typeof input.text === "string" ? input.text.trim() : "";
  if (!text) return fail("EMPTY_ANSWER", "Enter an answer first");
  if (typeof answer === "string") return { text };
  const { turnIndex } = input as { turnIndex?: unknown };
  // The index becomes part of a field path, so nothing but a small integer passes.
  if (typeof turnIndex !== "number" || !Number.isInteger(turnIndex) || turnIndex < 0 || turnIndex > MAX_TURN_INDEX) {
    return fail("MOVED_ON", MESSAGES.movedOn);
  }
  return { text, turnIndex };
}

const isTooLong = (text: string) => text.length > MAX_ANSWER_CHARS;

export type InterviewStepResult =
  | {
      success: true;
      done: false;
      question: string;
      /** Set when the interview has moved past `question`: everything that is saved now. */
      turns?: SavedTurn[];
      /** Practice mode only: null when the model gave no usable feedback. */
      feedback?: AnswerFeedback | null;
      /** Practice + adaptive only: level of the answered question, and how the next one moves. */
      level?: InterviewLevel;
      levelTrend?: LevelTrend;
      nextLevel?: InterviewLevel;
    }
  | {
      success: true;
      done: true;
      feedback: InterviewFeedback;
      excludedFromVerdict?: true;
      /** The full report. Always sent by this version; an older server leaves it out. */
      detail?: InterviewDetail;
    }
  | InterviewFailure;

const excludedField = (doc: Pick<InterviewSessionDoc, "excludedFromVerdict">) =>
  doc.excludedFromVerdict === true ? { excludedFromVerdict: true as const } : {};

/** The full report of a finished interview, with the stored score beside each answer. */
async function reportDetail(userId: string, doc: Session & { feedback: InterviewFeedback }): Promise<InterviewDetail> {
  const detail = toInterviewDetail(doc);
  return { ...detail, ...(await withAnswerScores(userId, detail.id, detail.turns)) };
}

const doneStep = async (
  userId: string,
  doc: Session & { feedback: InterviewFeedback }
): Promise<InterviewStepResult> => ({
  success: true,
  done: true,
  feedback: doc.feedback,
  ...excludedField(doc),
  detail: await reportDetail(userId, doc),
});

/** The step after question `turnIndex` when its next question is already stored. */
async function storedStep(doc: Session, turnIndex: number): Promise<InterviewStepResult> {
  const turn = doc.turns[turnIndex];
  const next = doc.turns[turnIndex + 1];
  const last = doc.turns[doc.turns.length - 1];
  const step = {
    success: true,
    done: false,
    question: next.question,
    ...(next.answer?.trim() ? { turns: toSavedTurns(doc.turns) } : {}),
  } as const;
  const settings = sessionSettings(doc, await isRoundsPracticeEnabled());
  if (settings.mode !== "practice") return step;
  const level = parseLevel(turn.level) ?? doc.difficulty;
  const following = parseLevel(next.level) ?? level;
  const trend: LevelTrend =
    following === level ? "same" : nextLevel(level, 10) === following ? "harder" : "easier";
  return {
    ...step,
    feedback: turn.feedback ?? null,
    ...(settings.adaptive
      ? { level, nextLevel: parseLevel(last.level) ?? following, levelTrend: trend }
      : {}),
  };
}

/** The step for the saved answer `turnIndex` when no question is to be fetched, else null. */
async function settledStep(userId: string, doc: Session, turnIndex: number): Promise<InterviewStepResult | null> {
  if (doc.status === "completed") {
    return doc.feedback
      ? await doneStep(userId, { ...doc, feedback: doc.feedback })
      : fail("ALREADY_FINISHED", MESSAGES.alreadyFinished);
  }
  if (doc.turns[turnIndex + 1]) return await storedStep(doc, turnIndex);
  if (hasLiveClaim(doc)) {
    return fail("SCORING_IN_PROGRESS", MESSAGES.scoringInProgress, {
      stage: "scoring",
      answerSaved: true,
      answeredCount: countAnsweredTurns(doc.turns),
    });
  }
  return null;
}

/** Why the answer was not saved; `doc` when this answer is stored and only the next step is missing. */
async function explainRefusedAnswer(
  userId: string,
  sessionId: string,
  turnIndex: number,
  text: string
): Promise<{ result: InterviewStepResult } | { doc: Session }> {
  const doc = await getInterviewSession(sessionId, userId);
  if (!doc) return { result: fail("NOT_FOUND", MESSAGES.notFound) };
  const turn = doc.turns[turnIndex];
  if (turn?.answer?.trim() === text) {
    const result = await settledStep(userId, doc, turnIndex);
    return result ? { result } : { doc };
  }
  if (isTooLong(text)) return { result: fail("ANSWER_TOO_LONG", answerTooLong(text.length)) };
  if (doc.status === "completed") return { result: fail("ALREADY_FINISHED", MESSAGES.alreadyFinished) };
  // A question that is open again was refused because of a scoring that has just ended.
  const openAgain = turnIndex === doc.turns.length - 1 && !turn?.answer?.trim();
  if (hasLiveClaim(doc) || openAgain) {
    return { result: fail("ANSWER_BLOCKED_BY_SCORING", MESSAGES.answerBlocked) };
  }
  return { result: fail("MOVED_ON", MESSAGES.movedOn) };
}

/** The reply when the next question is not this request's to fetch or store. */
async function notOurQuestion(userId: string, sessionId: string, turnIndex: number): Promise<InterviewStepResult> {
  const doc = await getInterviewSession(sessionId, userId);
  if (!doc) return fail("NOT_FOUND", MESSAGES.notFound);
  return (
    (await settledStep(userId, doc, turnIndex)) ??
    fail("QUESTION_FAILED", MESSAGES.questionPending, {
      stage: "question",
      answerSaved: true,
      answeredCount: countAnsweredTurns(doc.turns),
    })
  );
}

/**
 * Asks for the question after the saved answer `turnIndex` and stores it once.
 * The claim comes before the daily limit, so one fetch runs per question.
 * Never throws.
 */
async function askNextQuestion(userId: string, session: Session, turnIndex: number): Promise<InterviewStepResult> {
  const sessionId = session._id.toString();
  const token = randomUUID();
  const release = () => releaseQuestion({ userId, sessionId, token });
  const answeredCount = countAnsweredTurns(session.turns);
  const saved = { stage: "question", answerSaved: true, answeredCount } as const;
  try {
    const roundsOn = await isRoundsPracticeEnabled();
    const settings = sessionSettings(session, roundsOn);
    const practice = settings.mode === "practice";

    const now = new Date();
    const doc = await claimQuestion({ userId, sessionId, turnIndex, token, now });
    if (!doc) return await notOurQuestion(userId, sessionId, turnIndex);
    const currentLevel: InterviewLevel = parseLevel(doc.turns[turnIndex]?.level) ?? doc.difficulty;

    await enforceAiUse(userId, "interview");
    const result = await generateInterviewTurn(
      {
        resumeText: doc.resumeText,
        skills: doc.skills,
        role: doc.role,
        difficulty: settings.adaptive ? currentLevel : doc.difficulty,
        turns: doc.turns,
        cvTopics: doc.cvTopicTitles,
        ...(roundsOn ? settings : {}),
      },
      false,
      { deadlineAt: now.getTime() + AI_DEADLINE_MS }
    );
    // Every ending goes through finishInterview, so a report is no answer here.
    if (result.type !== "question") {
      await release();
      return fail("QUESTION_FAILED", questionFailed(), saved);
    }

    // Practice: feedback and the next question came from this one call.
    // Real + adaptive: the model's hidden score only moves the level; it is
    // never stored as an answer score or returned to the client.
    const answerFeedback = practice ? (result.feedback ?? null) : null;
    const score = practice ? answerFeedback?.score : result.lastScore;
    const scored = settings.adaptive && typeof score === "number";
    const next: InterviewLevel = scored ? nextLevel(currentLevel, score) : currentLevel;

    const added = await appendNextQuestion({
      userId,
      sessionId,
      turnIndex,
      token,
      question: result.question,
      ...(settings.adaptive ? { level: next } : {}),
      ...(practice ? { practice: { feedback: answerFeedback } } : {}),
    });
    // Another request finished the interview or took over the question.
    if (!added) return await notOurQuestion(userId, sessionId, turnIndex);

    if (!practice) return { success: true, done: false, question: result.question };
    return {
      success: true,
      done: false,
      question: result.question,
      feedback: answerFeedback,
      ...(settings.adaptive
        ? {
            level: currentLevel,
            nextLevel: next,
            levelTrend: scored ? levelTrend(currentLevel, score) : ("same" as LevelTrend),
          }
        : {}),
    };
  } catch (error) {
    await release();
    if (error instanceof AiLimitError) return fail("AI_LIMIT_REACHED", questionLimit(), saved);
    if (error instanceof AiBudgetError) {
      return fail("AI_BUDGET_REACHED", questionBudget(answeredCount, error.resetsAt), saved);
    }
    logError("action/submitInterviewAnswer", error, { userId });
    return fail("QUESTION_FAILED", questionFailed(), saved);
  }
}

/**
 * Saves the answer first, then asks for the next question or, when the time or
 * the turn ceiling is reached, finishes. Sending the same answer again is safe.
 */
export async function submitInterviewAnswer(
  sessionId: string,
  answer: string | AnswerInput
): Promise<InterviewStepResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return fail("UNAUTHORIZED", "Unauthorized");

    const input = readAnswer(sessionId, answer);
    if ("success" in input) return input;

    let turnIndex = input.turnIndex;
    if (turnIndex === undefined) {
      const current = await getInterviewSession(sessionId, userId);
      if (!current) return fail("NOT_FOUND", MESSAGES.notFound);
      if (current.turns.length === 0) return fail("MOVED_ON", MESSAGES.movedOn);
      turnIndex = current.turns.length - 1;
    }

    // A long answer is never saved, but one saved before the limit can still move on.
    let doc = isTooLong(input.text)
      ? null
      : await saveAnswer({ userId, sessionId, turnIndex, answer: input.text });
    if (!doc) {
      const refused = await explainRefusedAnswer(userId, sessionId, turnIndex, input.text);
      if ("result" in refused) return refused.result;
      doc = refused.doc;
    }

    // Whichever comes first: the candidate's chosen duration running out,
    // or the defensive turn-count ceiling.
    const isFinal = doc.turns.length >= interviewConfig.maxTurns || isInterviewTimeUp(doc);
    if (!isFinal) return await askNextQuestion(userId, doc, turnIndex);

    const outcome = await finishInterview(userId, sessionId, "live");
    if (outcome.kind === "report") return await doneStep(userId, outcome.session);
    if (outcome.kind === "closed") return fail("ALREADY_FINISHED", MESSAGES.alreadyFinished);
    return { ...outcome.failure, answerSaved: true };
  } catch (error) {
    logError("action/submitInterviewAnswer", error, { userId: logUserId });
    return fail("ANSWER_NOT_SAVED", MESSAGES.sendFailed);
  }
}

export type RetryInterviewResult =
  | { success: true; feedback: AnswerFeedback | null; bestScore: number | null }
  | InterviewFailure;

/**
 * Practice mode only: re-answer the question that was just answered and get
 * feedback on the new attempt (one feedback-only AI call, no new question).
 * The best score across attempts is the one kept for the question.
 */
export async function retryInterviewAnswer(
  sessionId: string,
  answer: string | AnswerInput
): Promise<RetryInterviewResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return fail("UNAUTHORIZED", "Unauthorized");

    const input = readAnswer(sessionId, answer);
    if ("success" in input) return input;
    if (isTooLong(input.text)) return fail("ANSWER_TOO_LONG", answerTooLong(input.text.length));

    const doc = await getInterviewSession(sessionId, userId);
    if (!doc) return fail("NOT_FOUND", MESSAGES.notFound);
    if (doc.status !== "in_progress") return fail("ALREADY_FINISHED", MESSAGES.alreadyFinished);
    if (isInterviewTimeUp(doc)) return fail("TIME_UP", "Time is up");
    const settings = sessionSettings(doc, await isRoundsPracticeEnabled());
    if (settings.mode !== "practice") {
      return fail("NOT_RETRYABLE", "Retry is only available in practice mode");
    }

    // The retried question is the most recently answered one; the next
    // question has already been appended after it and is still unanswered.
    const turnIndex = doc.turns.length - 2;
    const target = doc.turns[turnIndex];
    const nothingToRetry = !target?.answer || Boolean(doc.turns[doc.turns.length - 1].answer);
    if (input.turnIndex !== undefined && (input.turnIndex !== turnIndex || nothingToRetry)) {
      return fail("MOVED_ON", MESSAGES.movedOn);
    }
    if (nothingToRetry) return fail("NOT_RETRYABLE", "Nothing to retry");
    if (hasLiveClaim(doc)) return fail("ANSWER_BLOCKED_BY_SCORING", MESSAGES.answerBlocked);

    await enforceAiUse(userId, "interview");

    const { feedback } = await generateAnswerFeedback(target.question, input.text, settings.round, {
      deadlineAt: Date.now() + AI_DEADLINE_MS,
    });
    const previousBest = typeof target.bestScore === "number" ? target.bestScore : null;
    if (!feedback) return { success: true, feedback: null, bestScore: previousBest };

    // The stored answer follows the best attempt so it matches the stored score.
    const isNewBest = previousBest === null || feedback.score > previousBest;
    const saved = await saveRetry({
      userId,
      sessionId,
      turnIndex,
      previousAttempts: target.attempts,
      feedback,
      ...(isNewBest ? { best: { score: feedback.score, answer: input.text } } : {}),
    });
    if (!saved) {
      const current = await getInterviewSession(sessionId, userId);
      if (!current) return fail("NOT_FOUND", MESSAGES.notFound);
      if (current.status === "completed") return fail("ALREADY_FINISHED", MESSAGES.alreadyFinished);
      if (hasLiveClaim(current)) return fail("ANSWER_BLOCKED_BY_SCORING", MESSAGES.answerBlocked);
      return fail("MOVED_ON", MESSAGES.movedOn);
    }
    return { success: true, feedback, bestScore: isNewBest ? feedback.score : previousBest };
  } catch (error) {
    if (error instanceof AiLimitError) return fail("AI_LIMIT_REACHED", retryLimit(), { stage: "retry" });
    if (error instanceof AiBudgetError) {
      return fail("AI_BUDGET_REACHED", retryBudget(error.resetsAt), { stage: "retry" });
    }
    logError("action/retryInterviewAnswer", error, { userId: logUserId });
    return fail("RETRY_FAILED", MESSAGES.retryFailed);
  }
}

export type ContinueInterviewResult =
  | {
      success: true;
      /** In order. `answer` is left out when blank. Only the last one can be open. */
      turns: SavedTurn[];
      /** Server's time left, > 0. */
      remainingMs: number;
    }
  | InterviewFailure;

/** The maximum number of questions is reached and the last one is answered. */
function noQuestionLeft({ turns }: Pick<InterviewSessionDoc, "turns">): boolean {
  return turns.length >= interviewConfig.maxTurns && Boolean(turns[turns.length - 1]?.answer?.trim());
}

/** Opens an interrupted interview: what is saved and the time left. Changes nothing and never calls the AI. */
export async function continueInterview(sessionId: string): Promise<ContinueInterviewResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return fail("UNAUTHORIZED", "Unauthorized");
    if (!isValidSessionId(sessionId)) return fail("NOT_FOUND", MESSAGES.notFound);

    const doc = await getInterviewSession(sessionId, userId);
    if (!doc) return fail("NOT_FOUND", MESSAGES.notFound);
    if (doc.status === "completed") {
      return doc.feedback
        ? fail("ALREADY_FINISHED", MESSAGES.alreadyFinishedClose)
        : fail("ALREADY_FINISHED", MESSAGES.closed, { answeredCount: 0 });
    }

    const answeredCount = countAnsweredTurns(doc.turns);
    // The stored mode counts, also while rounds and practice mode is switched off.
    if (normalizeSessionSettings(doc).mode === "practice") {
      return fail("NOT_CONTINUABLE", MESSAGES.practiceNotContinued, { answeredCount });
    }
    if (hasLiveClaim(doc)) return fail("SCORING_IN_PROGRESS", MESSAGES.scoringInProgress, { answeredCount });
    const left = remainingMs(doc);
    if (left === 0) return fail("TIME_UP", timeUpForInterview(answeredCount), { answeredCount });
    if (noQuestionLeft(doc)) return fail("NOT_CONTINUABLE", noMoreQuestions(answeredCount), { answeredCount });
    return { success: true, turns: toSavedTurns(doc.turns), remainingMs: left };
  } catch (error) {
    logError("action/continueInterview", error, { userId: logUserId });
    return fail("OPEN_FAILED", MESSAGES.openFailed);
  }
}

export type EndInterviewResult =
  | {
      success: true;
      feedback: InterviewFeedback;
      noAnswers?: false;
      excludedFromVerdict?: true;
      /** The full report. Always sent by this version; an older server leaves it out. */
      detail?: InterviewDetail;
    }
  | { success: true; noAnswers: true }
  | InterviewFailure;

/** Ends the interview open in the page, scoring the answers given so far. */
export async function endInterviewEarly(sessionId: string): Promise<EndInterviewResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return fail("UNAUTHORIZED", "Unauthorized");
    if (!isValidSessionId(sessionId)) return fail("NOT_FOUND", MESSAGES.notFound);

    const outcome = await finishInterview(userId, sessionId, "live");
    if (outcome.kind === "failed") return outcome.failure;
    if (outcome.kind === "closed") return { success: true, noAnswers: true };
    return {
      success: true,
      feedback: outcome.session.feedback,
      ...excludedField(outcome.session),
      detail: await reportDetail(userId, outcome.session),
    };
  } catch (error) {
    logError("action/endInterviewEarly", error, { userId: logUserId });
    return fail("SCORING_FAILED", scoringFailed(), { stage: "scoring" });
  }
}

export type FinishPastInterviewResult =
  | { success: true; detail: InterviewDetail }
  | { success: true; noAnswers: true }
  | InterviewFailure;

/** Report tab feedback button: scores an unfinished interview, or opens the stored report. */
export async function finishPastInterview(sessionId: string): Promise<FinishPastInterviewResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return fail("UNAUTHORIZED", "Unauthorized");
    if (!isValidSessionId(sessionId)) return fail("NOT_FOUND", MESSAGES.notFound);

    const outcome = await finishInterview(userId, sessionId, "report-tab");
    if (outcome.kind === "failed") return outcome.failure;
    if (outcome.kind === "closed") return { success: true, noAnswers: true };
    return { success: true, detail: await reportDetail(userId, outcome.session) };
  } catch (error) {
    logError("action/finishPastInterview", error, { userId: logUserId });
    return fail("SCORING_FAILED", scoringFailed(), { stage: "scoring" });
  }
}

export type ClosePastInterviewResult = { success: true } | InterviewFailure;

/** Report tab "Close interview": only for interviews without answers. Never calls the AI. */
export async function closePastInterview(sessionId: string): Promise<ClosePastInterviewResult> {
  let logUserId: string | null = null;
  try {
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return fail("UNAUTHORIZED", "Unauthorized");
    if (!isValidSessionId(sessionId)) return fail("NOT_FOUND", MESSAGES.notFound);

    if (await closeWithoutAnswers({ userId, sessionId })) return { success: true };
    const doc = await getInterviewSession(sessionId, userId);
    if (!doc) return fail("NOT_FOUND", MESSAGES.notFound);
    if (doc.status === "completed") {
      return doc.feedback ? fail("ALREADY_FINISHED", MESSAGES.alreadyFinishedClose) : { success: true };
    }
    return fail("ANSWERS_APPEARED", MESSAGES.answersAppeared, { answeredCount: countAnsweredTurns(doc.turns) });
  } catch (error) {
    logError("action/closePastInterview", error, { userId: logUserId });
    return fail("CLOSE_FAILED", MESSAGES.closeFailed);
  }
}

export interface InterviewSummary {
  id: string;
  role: string;
  /** The role may be suggested for the next interview. */
  roleGiven: boolean;
  difficulty: string;
  durationMinutes: number;
  status: "in_progress" | "completed";
  /** Saved, non-blank answers. */
  answeredCount: number;
  score?: number;
  endedWithoutAnswers?: boolean;
  createdAt: string;
  round: InterviewRound;
  mode: InterviewMode;
  /** Server's time left when the list was read; 0 when finished. */
  remainingMs: number;
  /** Unfinished, real, and a question is open or can still be asked. Does not look at the time. */
  canContinue: boolean;
}

export async function getMyInterviewSessions(): Promise<InterviewSummary[]> {
  const userId = await getCurrentUserId();
  if (!userId) return [];

  const docs = await listInterviewSessions(userId);
  return docs.map((d) => {
    const { round, mode } = normalizeSessionSettings(d);
    const unfinished = d.status === "in_progress";
    return {
      id: d._id.toString(),
      role: d.role,
      roleGiven: isGivenRole(d),
      difficulty: d.difficulty,
      durationMinutes: d.durationMinutes,
      status: d.status,
      answeredCount: countAnsweredTurns(d.turns),
      score: d.feedback?.score,
      endedWithoutAnswers: d.endedWithoutAnswers,
      createdAt: d.createdAt.toISOString(),
      round,
      mode,
      remainingMs: unfinished ? remainingMs(d) : 0,
      canContinue: unfinished && mode === "real" && !noQuestionLeft(d),
    };
  });
}

export type InterviewDetail = InterviewDetailView;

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
    return await reportDetail(userId, { ...doc, feedback: doc.feedback });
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
  const startedAt = Date.now();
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
    const result = await generateLearningInsights(sessions, [], { deadlineAt: aiDeadline(startedAt) });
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
    return { success: false, error: LEARNING_PLAN_FAILED };
  }
}
