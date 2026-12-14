/**
 * MongoDB access for mock interview sessions. Single collection,
 * one document per interview - small enough that there's no need to
 * split questions/answers into their own collection.
 */
import { ObjectId, type Collection } from "mongodb";
import client from "@/lib/mongodb";
import type { InterviewTurn } from "./generator";
import {
  normalizeSessionSettings,
  type AnswerFeedback,
  type InterviewLevel,
  type InterviewMode,
  type InterviewRound,
} from "./rounds";

const COLLECTION = "interviewSessions";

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
    createdAt: now,
    updatedAt: now,
  };
  const result = await collection.insertOne(doc);
  return { ...doc, _id: result.insertedId };
}

/** True once the session's allotted time has elapsed - used to force a
 * final evaluation even if the turn-count cap hasn't been hit yet. */
export function isInterviewTimeUp(doc: Pick<InterviewSessionDoc, "createdAt" | "durationMinutes">): boolean {
  const deadline = doc.createdAt.getTime() + doc.durationMinutes * 60_000;
  return Date.now() >= deadline;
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

export async function appendQuestion(
  sessionId: string,
  question: string,
  level?: InterviewLevel
): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne(
    { _id: new ObjectId(sessionId) },
    {
      $push: { turns: { question, ...(level ? { level } : {}) } },
      $set: { updatedAt: new Date() },
    }
  );
}

/** Records practice feedback for a turn (null = unavailable) and its attempt count. */
export async function recordTurnFeedback(
  sessionId: string,
  turnIndex: number,
  feedback: AnswerFeedback | null,
  attempts: number
): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne(
    { _id: new ObjectId(sessionId), status: "in_progress" },
    {
      $set: {
        [`turns.${turnIndex}.feedback`]: feedback,
        [`turns.${turnIndex}.attempts`]: attempts,
        updatedAt: new Date(),
      },
    }
  );
}

/** Sets the turn's best score; `answer` replaces the stored answer when given (new best attempt). */
export async function setTurnBest(
  sessionId: string,
  turnIndex: number,
  bestScore: number,
  answer?: string
): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne(
    { _id: new ObjectId(sessionId), status: "in_progress" },
    {
      $set: {
        [`turns.${turnIndex}.bestScore`]: bestScore,
        ...(answer !== undefined ? { [`turns.${turnIndex}.answer`]: answer } : {}),
        updatedAt: new Date(),
      },
    }
  );
}

export async function answerLastTurn(sessionId: string, answer: string): Promise<void> {
  const collection = await getCollection();
  const doc = await collection.findOne({ _id: new ObjectId(sessionId) });
  if (!doc || doc.turns.length === 0) return;
  const lastIndex = doc.turns.length - 1;
  await collection.updateOne(
    { _id: new ObjectId(sessionId) },
    { $set: { [`turns.${lastIndex}.answer`]: answer, updatedAt: new Date() } }
  );
}

export async function completeInterviewSession(
  sessionId: string,
  feedback: InterviewFeedback
): Promise<void> {
  const collection = await getCollection();
  const now = new Date();
  await collection.updateOne(
    { _id: new ObjectId(sessionId) },
    { $set: { status: "completed", feedback, updatedAt: now, completedAt: now } }
  );
}

/** Marks a session completed without feedback (zero answered turns).
 * No `feedback` is written, so the session never feeds the learning plan. */
export async function completeInterviewWithoutFeedback(sessionId: string): Promise<void> {
  const collection = await getCollection();
  const now = new Date();
  await collection.updateOne(
    { _id: new ObjectId(sessionId) },
    { $set: { status: "completed", endedWithoutAnswers: true, updatedAt: now, completedAt: now } }
  );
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
