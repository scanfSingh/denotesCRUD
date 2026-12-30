/**
 * The one way an interview ends: last answer, time up, "End interview" and the
 * Report tab. Claims the scoring on the session, makes one bounded AI attempt
 * and stores the result only while the claim is still its own. Server only.
 * Logs ids, codes and counts, never interview content.
 */
import { randomUUID } from "crypto";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError, getConfirmedProviders, nextUtcMonthStart } from "@/lib/ai/budget";
import { featureFlags } from "@/lib/featureFlags";
import { appendInterviewFeedback } from "@/lib/jobReady/feedbackStore";
import { logError } from "@/lib/logger";
import type { AiProvider } from "@/types/aiSpend";
import type { InterviewFailure, InterviewFailureCode } from "@/types/interview";
import { saveAnswerScores } from "./answerScoreStore";
import { AI_DEADLINE_MS, FREE_SCORING_ATTEMPTS } from "./finishConfig";
import { generateFinalReport, type InterviewTurn } from "./generator";
import { MESSAGES, scoringBudget, scoringFailed, scoringFailedAfterFree, scoringLimit } from "./messages";
import { sanitizeAnswerScores } from "./progress";
import { normalizeSessionSettings, type InterviewMode } from "./rounds";
import { answerShortfall, countAnsweredTurns } from "./sessionView";
import {
  claimScoring,
  closeWithoutAnswers,
  getInterviewSession,
  hasLiveClaim,
  releaseScoring,
  storeReport,
  type InterviewFeedback,
  type Session,
} from "./store";

export type FinishOutcome =
  | { kind: "report"; session: Session & { feedback: InterviewFeedback } }
  | { kind: "closed" }
  | { kind: "failed"; failure: InterviewFailure };

type FinishedVia = "live" | "report-tab";

const SCOPE = "lib/interview/finish";
/** One retry when another request changed the session in between. */
const MAX_PASSES = 2;

function failed(code: InterviewFailureCode, error: string, answeredCount?: number): FinishOutcome {
  return {
    kind: "failed",
    failure: {
      success: false,
      error,
      code,
      stage: "scoring",
      ...(answeredCount !== undefined ? { answeredCount } : {}),
    },
  };
}

function finished(session: Session): FinishOutcome {
  return session.feedback
    ? { kind: "report", session: { ...session, feedback: session.feedback } }
    : { kind: "closed" };
}

/** Stores per-answer scores for a just-completed session. Flag-gated and
 * failure-tolerant: a problem here must never affect the interview result. */
async function persistAnswerScores(
  userId: string,
  sessionId: string,
  rawScores: unknown,
  turns: InterviewTurn[],
  mode: InterviewMode,
  excluded: boolean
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
    if (excluded) await saveAnswerScores(userId, sessionId, scores, mode, { excludedFromVerdict: true });
    else await saveAnswerScores(userId, sessionId, scores, mode);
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

/** Scores a claimed session. Uses only the claimed document, so the report
 * covers every answer that was saved when the scoring started. */
async function scoreClaimed(args: {
  userId: string;
  sessionId: string;
  session: Session;
  token: string;
  startedAt: Date;
  providers: AiProvider[];
  via: FinishedVia;
}): Promise<FinishOutcome> {
  const { userId, sessionId, session, token, startedAt } = args;
  const turns = session.turns.filter((t) => t.answer?.trim());
  const count = turns.length;
  const attempts = session.scoringAttempts ?? 1;
  const release = (refund: boolean) => releaseScoring({ userId, sessionId, token, refund });

  // Decided after the claim, so the count is exact with two tabs.
  if (attempts > FREE_SCORING_ATTEMPTS) {
    try {
      await enforceAiUse(userId, "interview");
    } catch (error) {
      await release(true);
      if (error instanceof AiLimitError) return failed("AI_LIMIT_REACHED", scoringLimit(count), count);
      if (error instanceof AiBudgetError) {
        return failed("AI_BUDGET_REACHED", scoringBudget(count, error.resetsAt), count);
      }
      logError(SCOPE, error, { userId, sessionId, operation: "enforceAiUse" });
      return failed("SCORING_FAILED", scoringFailed(count), count);
    }
  }

  const settings = normalizeSessionSettings(session);
  const result = await generateFinalReport(
    {
      resumeText: session.resumeText,
      skills: session.skills,
      role: session.role,
      difficulty: session.difficulty,
      turns,
      cvTopics: session.cvTopicTitles,
      ...settings,
    },
    { providers: args.providers, deadlineAt: startedAt.getTime() + AI_DEADLINE_MS }
  );
  if (!result.ok) {
    await release(!result.requestSent);
    const freeUsed = result.requestSent && attempts >= FREE_SCORING_ATTEMPTS;
    return failed("SCORING_FAILED", freeUsed ? scoringFailedAfterFree(count) : scoringFailed(count), count);
  }

  const { answerScores, ...feedback } = result.report;
  const completedAt = new Date();
  const startedBeforeMarker = args.via === "report-tab" && session.schemaVersion === undefined;
  const excluded = startedBeforeMarker || answerShortfall(session) !== null;
  if (!(await storeReport({ userId, sessionId, token, feedback, completedAt, excluded }))) {
    const current = await getInterviewSession(sessionId, userId);
    return current?.status === "completed"
      ? finished(current)
      : failed("SCORING_FAILED", scoringFailed(count), count);
  }

  await persistAnswerScores(userId, sessionId, answerScores, turns, settings.mode, excluded);
  await appendFeedbackToCvTopics(userId, sessionId);
  return {
    kind: "report",
    session: {
      ...session,
      status: "completed",
      feedback,
      completedAt,
      updatedAt: completedAt,
      scoringClaim: undefined,
      ...(excluded ? { excludedFromVerdict: true as const } : {}),
    },
  };
}

/** Ends the user's interview. Safe to repeat and to call from two tabs. Never throws. */
export async function finishInterview(
  userId: string,
  sessionId: string,
  via: FinishedVia
): Promise<FinishOutcome> {
  const token = randomUUID();
  let claiming = false;
  let count: number | undefined;
  try {
    for (let pass = 0; pass < MAX_PASSES; pass += 1) {
      const session = await getInterviewSession(sessionId, userId);
      if (!session) return failed("NOT_FOUND", MESSAGES.notFound);
      if (session.status === "completed") return finished(session);

      count = countAnsweredTurns(session.turns);
      if (count === 0) {
        if (via === "report-tab") return failed("NO_ANSWERS", MESSAGES.noAnswers, 0);
        try {
          if (await closeWithoutAnswers({ userId, sessionId })) return { kind: "closed" };
        } catch (error) {
          logError(SCOPE, error, { userId, sessionId, operation: "closeWithoutAnswers" });
          return failed("CLOSE_FAILED", MESSAGES.closeFailed, 0);
        }
        continue; // an answer was saved, or it was finished elsewhere
      }
      if (hasLiveClaim(session)) break;

      const confirmed = await getConfirmedProviders("interview");
      if (!confirmed.ok) {
        return confirmed.reason === "over-cap"
          ? failed("AI_BUDGET_REACHED", scoringBudget(count, nextUtcMonthStart()), count)
          : failed("SCORING_FAILED", scoringFailed(count), count);
      }

      const startedAt = new Date();
      claiming = true;
      const claimed = await claimScoring({ userId, sessionId, token, now: startedAt });
      if (!claimed) {
        claiming = false;
        continue;
      }
      return await scoreClaimed({
        userId,
        sessionId,
        session: claimed,
        token,
        startedAt,
        providers: confirmed.providers,
        via,
      });
    }
    return failed("SCORING_IN_PROGRESS", MESSAGES.scoringInProgress, count);
  } catch (error) {
    logError(SCOPE, error, { userId, sessionId, operation: "finishInterview" });
    if (claiming) await releaseScoring({ userId, sessionId, token, refund: false });
    return failed("SCORING_FAILED", scoringFailed(count), count);
  }
}
