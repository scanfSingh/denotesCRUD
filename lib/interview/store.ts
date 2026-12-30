/**
 * MongoDB access for mock interview sessions. Single collection,
 * one document per interview - small enough that there's no need to
 * split questions/answers into their own collection.
 */
import { ObjectId, type Collection, type Filter } from "mongodb";
import client from "@/lib/mongodb";
import { logError } from "@/lib/logger";
import { QUESTION_LEASE_MS, SCORING_LEASE_MS } from "./finishConfig";
import type { InterviewTurn } from "./generator";
import { MIN_ANSWERS_FOR_VERDICT } from "./jobReadyVerdict";
import {
  normalizeSessionSettings,
  type AnswerFeedback,
  type InterviewLevel,
  type InterviewMode,
  type InterviewRound,
} from "./rounds";

const COLLECTION = "interviewSessions";

/** Written to every new session. Sessions without it were started before the field existed. */
export const SESSION_SCHEMA_VERSION = 1;

export interface InterviewFeedback {
  summary: string;
  strengths: string[];
  improvements: string[];
  score: number;
}

export type InterviewDurationMinutes = 30 | 60 | 90;

export interface InterviewSessionDoc {
  _id?: ObjectId;
  userId: ObjectId;
  resumeText: string;
  resumeFileName: string;
  skills: string[];
  role: string;
  difficulty: "easy" | "medium" | "hard";
  durationMinutes: InterviewDurationMinutes;
  status: "in_progress" | "completed";
  turns: InterviewTurn[];
  feedback?: InterviewFeedback;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
  /** Set when the interview was ended with zero answered turns; no feedback is stored. */
  endedWithoutAnswers?: boolean;
  /** CV topic titles in play for this session (titles only, max 12). */
  cvTopicTitles?: string[];
  /** Missing on old sessions: read as technical / real / non-adaptive (see normalizeSessionSettings). */
  round?: InterviewRound;
  mode?: InterviewMode;
  adaptive?: boolean;
  /** Written by createInterviewSession. Missing = started before this field existed. */
  schemaVersion?: number;
  /** Answers needed to count towards Job ready, fixed at the start. Missing = started before the rule. */
  minAnswersForVerdict?: number;
  /** Present while a scoring attempt runs. */
  scoringClaim?: { token: string; startedAt: Date };
  /** Present while the question after the last answer is being fetched. */
  questionClaim?: { token: string; startedAt: Date };
  /** Final-scoring attempts used. Missing = 0. */
  scoringAttempts?: number;
  /** Stored with the result; only ever true. Left out of the Job ready verdict. */
  excludedFromVerdict?: true;
}

async function getCollection(): Promise<Collection<InterviewSessionDoc>> {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<InterviewSessionDoc>(COLLECTION);
}

export async function createInterviewSession(input: {
  userId: string;
  resumeText: string;
  resumeFileName: string;
  skills: string[];
  role: string;
  difficulty: "easy" | "medium" | "hard";
  durationMinutes: InterviewDurationMinutes;
  firstQuestion: string;
  cvTopicTitles?: string[];
  round?: InterviewRound;
  mode?: InterviewMode;
  adaptive?: boolean;
}): Promise<InterviewSessionDoc & { _id: ObjectId }> {
  const collection = await getCollection();
  const now = new Date();
  const doc: InterviewSessionDoc = {
    userId: new ObjectId(input.userId),
    resumeText: input.resumeText,
    resumeFileName: input.resumeFileName,
    skills: input.skills,
    role: input.role,
    difficulty: input.difficulty,
    durationMinutes: input.durationMinutes,
    status: "in_progress",
    turns: [
      {
        question: input.firstQuestion,
        ...(input.adaptive ? { level: input.difficulty } : {}),
      },
    ],
    ...(input.round ? { round: input.round } : {}),
    ...(input.mode ? { mode: input.mode } : {}),
    ...(input.adaptive !== undefined ? { adaptive: input.adaptive } : {}),
    ...(input.cvTopicTitles && input.cvTopicTitles.length > 0
      ? { cvTopicTitles: input.cvTopicTitles }
      : {}),
    schemaVersion: SESSION_SCHEMA_VERSION,
    minAnswersForVerdict: MIN_ANSWERS_FOR_VERDICT,
    createdAt: now,
    updatedAt: now,
  };
  const result = await collection.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

type Timed = Pick<InterviewSessionDoc, "createdAt" | "durationMinutes">;

/** Time left of the chosen duration, never below 0. */
export function remainingMs(doc: Timed, now: number = Date.now()): number {
  return Math.max(0, doc.createdAt.getTime() + doc.durationMinutes * 60_000 - now);
}

/** True once the session's allotted time has elapsed - used to force a
 * final evaluation even if the turn-count cap hasn't been hit yet. */
export function isInterviewTimeUp(doc: Timed): boolean {
  return remainingMs(doc) === 0;
}

/** Only ever returns a session belonging to the given user - callers
 * never need to separately check ownership. */
export async function getInterviewSession(
  sessionId: string,
  userId: string
): Promise<(InterviewSessionDoc & { _id: ObjectId }) | null> {
  const collection = await getCollection();
  const doc = await collection.findOne({
    _id: new ObjectId(sessionId),
    userId: new ObjectId(userId),
  });
  return doc as (InterviewSessionDoc & { _id: ObjectId }) | null;
}

export type Session = InterviewSessionDoc & { _id: ObjectId };
interface SessionRef {
  userId: string;
  sessionId: string;
}

/** Every write below only touches the user's own, unfinished session. */
function own({ userId, sessionId }: SessionRef) {
  return { _id: new ObjectId(sessionId), userId: new ObjectId(userId), status: "in_progress" as const };
}

const ANSWERED = /\S/;
/** Missing, null, empty or blank. */
const unanswered = { $not: ANSWERED };

/** No scoring attempt is running: no claim, or one older than the lease. */
function noLiveClaim(now: Date): Filter<InterviewSessionDoc> {
  return {
    $or: [
      { "scoringClaim.startedAt": { $exists: false } },
      { "scoringClaim.startedAt": { $lte: new Date(now.getTime() - SCORING_LEASE_MS) } },
    ],
  };
}

/** Same rule as noLiveClaim, for a document that was already read. */
export function hasLiveClaim(doc: Pick<InterviewSessionDoc, "scoringClaim">, now: Date = new Date()): boolean {
  const startedAt = doc.scoringClaim?.startedAt;
  return startedAt instanceof Date && startedAt.getTime() > now.getTime() - SCORING_LEASE_MS;
}

/**
 * Saves the answer to the open question `turnIndex`. Returns the document
 * after the write, or null when refused. An expired claim is removed, so a
 * very late scorer cannot store a report that lacks this answer.
 */
export async function saveAnswer(
  input: SessionRef & { turnIndex: number; answer: string }
): Promise<Session | null> {
  const collection = await getCollection();
  const now = new Date();
  const doc = await collection.findOneAndUpdate(
    {
      ...own(input),
      turns: { $size: input.turnIndex + 1 },
      [`turns.${input.turnIndex}.answer`]: unanswered,
      ...noLiveClaim(now),
    } as Filter<InterviewSessionDoc>,
    {
      $set: { [`turns.${input.turnIndex}.answer`]: input.answer, updatedAt: now },
      $unset: { scoringClaim: "", questionClaim: "" },
    },
    { returnDocument: "after" }
  );
  return doc as Session | null;
}

/**
 * Claims fetching the question after the answered last question `turnIndex`.
 * Returns the document after it, or null when refused.
 */
export async function claimQuestion(
  input: SessionRef & { turnIndex: number; token: string; now: Date }
): Promise<Session | null> {
  const collection = await getCollection();
  const { turnIndex: i, token, now } = input;
  const doc = await collection.findOneAndUpdate(
    {
      ...own(input),
      turns: { $size: i + 1 },
      [`turns.${i}.answer`]: ANSWERED,
      ...noLiveClaim(now),
      // Also matches when there is no claim.
      "questionClaim.startedAt": { $not: { $gt: new Date(now.getTime() - QUESTION_LEASE_MS) } },
    } as Filter<InterviewSessionDoc>,
    { $set: { questionClaim: { token, startedAt: now } } },
    { returnDocument: "after" }
  );
  return doc as Session | null;
}

/** Gives the question claim back. Never throws: a claim left behind expires. */
export async function releaseQuestion(input: SessionRef & { token: string }): Promise<void> {
  try {
    const collection = await getCollection();
    await collection.updateOne(
      { ...own(input), "questionClaim.token": input.token },
      { $unset: { questionClaim: "" } }
    );
  } catch (error) {
    logError("lib/interview/store", error, { operation: "releaseQuestion", sessionId: input.sessionId });
  }
}

/**
 * Adds the question that follows the answered question `turnIndex`, at most
 * once and only for the caller that holds the question claim. In practice mode the feedback on that answer is stored with it.
 */
export async function appendNextQuestion(
  input: SessionRef & {
    turnIndex: number;
    token: string;
    question: string;
    level?: InterviewLevel;
    practice?: { feedback: AnswerFeedback | null };
  }
): Promise<boolean> {
  const collection = await getCollection();
  const { turnIndex: i, question, level, practice } = input;
  const result = await collection.updateOne(
    {
      ...own(input),
      turns: { $size: i + 1 },
      [`turns.${i}.answer`]: ANSWERED,
      "questionClaim.token": input.token,
    } as Filter<InterviewSessionDoc>,
    {
      // Setting the next index appends; $push would conflict with turns.<i>.*.
      $set: {
        [`turns.${i + 1}`]: { question, ...(level ? { level } : {}) },
        ...(practice
          ? {
              [`turns.${i}.feedback`]: practice.feedback,
              [`turns.${i}.attempts`]: 1,
              ...(practice.feedback ? { [`turns.${i}.bestScore`]: practice.feedback.score } : {}),
            }
          : {}),
        updatedAt: new Date(),
      },
      $unset: { questionClaim: "" },
    }
  );
  return result.matchedCount > 0;
}

/**
 * Records a practice retry of question `turnIndex` while the question after it
 * is still open. `best` replaces the stored answer and best score. False when
 * another write came first.
 */
export async function saveRetry(
  input: SessionRef & {
    turnIndex: number;
    previousAttempts: number | undefined;
    feedback: AnswerFeedback;
    best?: { score: number; answer: string };
  }
): Promise<boolean> {
  const collection = await getCollection();
  const { turnIndex: i, previousAttempts, feedback, best } = input;
  const now = new Date();
  const result = await collection.updateOne(
    {
      ...own(input),
      turns: { $size: i + 2 },
      [`turns.${i}.answer`]: ANSWERED,
      [`turns.${i + 1}.answer`]: unanswered,
      [`turns.${i}.attempts`]: previousAttempts ?? { $exists: false },
      ...noLiveClaim(now),
    } as Filter<InterviewSessionDoc>,
    {
      $set: {
        [`turns.${i}.feedback`]: feedback,
        [`turns.${i}.attempts`]: (previousAttempts ?? 1) + 1,
        ...(best ? { [`turns.${i}.bestScore`]: best.score, [`turns.${i}.answer`]: best.answer } : {}),
        updatedAt: now,
      },
    }
  );
  return result.matchedCount > 0;
}

/**
 * Claims the scoring and counts the attempt in one write. Returns the document
 * after it (the answers to score), or null when refused.
 */
export async function claimScoring(input: SessionRef & { token: string; now: Date }): Promise<Session | null> {
  const collection = await getCollection();
  const doc = await collection.findOneAndUpdate(
    {
      ...own(input),
      turns: { $elemMatch: { answer: ANSWERED } },
      ...noLiveClaim(input.now),
    } as Filter<InterviewSessionDoc>,
    {
      $set: { scoringClaim: { token: input.token, startedAt: input.now } },
      $inc: { scoringAttempts: 1 },
    },
    { returnDocument: "after" }
  );
  return doc as Session | null;
}

/** Gives the claim back; `refund` also gives the attempt back. Never throws: a claim left behind expires. */
export async function releaseScoring(input: SessionRef & { token: string; refund: boolean }): Promise<void> {
  try {
    const collection = await getCollection();
    await collection.updateOne(
      { ...own(input), "scoringClaim.token": input.token },
      {
        $unset: { scoringClaim: "" },
        ...(input.refund ? { $inc: { scoringAttempts: -1 } } : {}),
      }
    );
  } catch (error) {
    logError("lib/interview/store", error, { operation: "releaseScoring", sessionId: input.sessionId });
  }
}

/** Completes the interview with its report. True only for the caller that holds the claim. */
export async function storeReport(
  input: SessionRef & { token: string; feedback: InterviewFeedback; completedAt: Date; excluded: boolean }
): Promise<boolean> {
  const collection = await getCollection();
  const result = await collection.updateOne(
    { ...own(input), "scoringClaim.token": input.token },
    {
      $set: {
        status: "completed",
        feedback: input.feedback,
        updatedAt: input.completedAt,
        completedAt: input.completedAt,
        ...(input.excluded ? { excludedFromVerdict: true as const } : {}),
      },
      $unset: { scoringClaim: "", questionClaim: "" },
    }
  );
  return result.matchedCount > 0;
}

/** Marks a session completed without feedback, only while it has no answers.
 * No `feedback` is written, so the session never feeds the learning plan. */
export async function closeWithoutAnswers(input: SessionRef): Promise<boolean> {
  const collection = await getCollection();
  const now = new Date();
  const result = await collection.updateOne(
    { ...own(input), turns: { $not: { $elemMatch: { answer: ANSWERED } } } } as Filter<InterviewSessionDoc>,
    { $set: { status: "completed", endedWithoutAnswers: true, updatedAt: now, completedAt: now } }
  );
  return result.matchedCount > 0;
}

export async function listInterviewSessions(
  userId: string,
  limit = 20
): Promise<(InterviewSessionDoc & { _id: ObjectId })[]> {
  const collection = await getCollection();
  const docs = await collection
    .find({ userId: new ObjectId(userId) })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
  return docs as (InterviewSessionDoc & { _id: ObjectId })[];
}

/** Role of the user's most recent interview session (projection only), or null. */
export async function getLatestSessionRole(userId: string): Promise<string | null> {
  const collection = await getCollection();
  const [latest] = await collection
    .find({ userId: new ObjectId(userId) }, { projection: { role: 1 } })
    .sort({ createdAt: -1 })
    .limit(1)
    .toArray();
  return (latest as { role?: string } | undefined)?.role || null;
}

export interface CompletedInterviewSummary {
  role: string;
  skills: string[];
  difficulty: "easy" | "medium" | "hard";
  feedback: InterviewFeedback;
  completedAt: Date;
}

/** Every completed interview's feedback for a user, most recent first -
 * the raw material for the cumulative "what to study next" learning
 * plan (see lib/interview/insightsGenerator.ts). Only sessions that
 * actually finished with feedback are included. */
export async function getCompletedInterviewFeedbacks(
  userId: string,
  limit = 50
): Promise<CompletedInterviewSummary[]> {
  const collection = await getCollection();
  const docs = await collection
    .find({ userId: new ObjectId(userId), status: "completed", feedback: { $exists: true } })
    .sort({ completedAt: -1 })
    .limit(limit)
    .toArray();

  // A plain loop with an early `continue` narrows d.feedback reliably.
  // (A previous version used a .filter() type predicate asserting
  // `InterviewSessionDoc & { feedback: InterviewFeedback }`, but
  // .toArray() actually yields WithId<InterviewSessionDoc> - which
  // requires _id, unlike the optional _id on InterviewSessionDoc - so
  // the predicate's type wasn't assignable to the real parameter type
  // and TypeScript silently didn't narrow through the subsequent .map().)
  const summaries: CompletedInterviewSummary[] = [];
  for (const d of docs) {
    if (!d.feedback) continue;
    summaries.push({
      role: d.role,
      skills: d.skills,
      difficulty: d.difficulty,
      feedback: d.feedback,
      completedAt: d.completedAt ?? d.updatedAt,
    });
  }
  return summaries;
}

export interface CompletedSessionScore {
  id: string;
  role: string;
  difficulty: string;
  score: number;
  completedAt: Date;
  /** Practice sessions never count towards the Job ready verdict. */
  mode?: InterviewMode;
  /** Only ever true: also left out of the verdict. */
  excludedFromVerdict?: true;
}

/** Score-only view of a user's completed sessions with feedback, most
 * recent first - the source for the progress trend. */
export async function getCompletedSessionScores(
  userId: string,
  limit = 50
): Promise<CompletedSessionScore[]> {
  const collection = await getCollection();
  const docs = await collection
    .find({ userId: new ObjectId(userId), status: "completed", feedback: { $exists: true } })
    .sort({ completedAt: -1 })
    .limit(limit)
    .toArray();

  const out: CompletedSessionScore[] = [];
  for (const d of docs) {
    if (!d.feedback) continue;
    out.push({
      id: d._id.toString(),
      role: d.role,
      difficulty: d.difficulty,
      score: d.feedback.score,
      completedAt: d.completedAt ?? d.updatedAt,
      mode: normalizeSessionSettings(d).mode,
      ...(d.excludedFromVerdict === true ? { excludedFromVerdict: true as const } : {}),
    });
  }
  return out;
}

/** Number of a user's completed interviews that have feedback - used to
 * tell whether the saved learning plan is stale. */
export async function countCompletedSessions(userId: string): Promise<number> {
  const collection = await getCollection();
  return collection.countDocuments({
    userId: new ObjectId(userId),
    status: "completed",
    feedback: { $exists: true },
  });
}

/**
 * Clears the CV copy (text and file name) stored on every one of a user's
 * interview sessions. Fields stay present as empty strings so the document
 * type still holds. Scores, turns, answers and feedback are untouched.
 * Returns the number of sessions modified; never logs content.
 */
export async function scrubSessionResumeCopies(userId: string): Promise<number> {
  const collection = await getCollection();
  const result = await collection.updateMany(
    { userId: new ObjectId(userId) },
    { $set: { resumeText: "", resumeFileName: "" } }
  );
  return result.modifiedCount;
}
