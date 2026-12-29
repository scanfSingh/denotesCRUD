/**
 * MongoDB access for per-answer interview scores (one document per
 * answered question). Every query is scoped by userId.
 *
 * Indexes are ensured (best-effort, once per process) by lib/db/indexes.ts.
 */
import { ObjectId, type Collection } from "mongodb";
import client from "@/lib/mongodb";
import { ensureAppIndexes } from "@/lib/db/indexes";
import type { SanitizedAnswerScore } from "./progress";

const COLLECTION = "interviewAnswerScores";

export interface InterviewAnswerScoreDoc {
  _id?: ObjectId;
  userId: ObjectId;
  sessionId: ObjectId;
  turnIndex: number;
  question: string;
  answer: string;
  topic: string;
  topicKey: string;
  score: number;
  /** Optional plain-text feedback and tip (lowest-scoring answers only). */
  feedback?: string;
  tip?: string;
  /** Missing reads as "real". */
  mode?: "practice" | "real";
  /** Only ever true: the interview is left out of the verdict and report card. */
  excludedFromVerdict?: true;
  createdAt: Date;
}

/** Answers that count for the report card: mode "real" or missing (old rows), and not excluded. */
const REAL_ONLY = {
  mode: { $ne: "practice" as const },
  excludedFromVerdict: { $ne: true as const },
};

async function getCollection(): Promise<Collection<InterviewAnswerScoreDoc>> {
  const mongoClient = await client.connect();
  const db = mongoClient.db();
  await ensureAppIndexes(db);
  return db.collection<InterviewAnswerScoreDoc>(COLLECTION);
}

/** Idempotent per (sessionId, turnIndex): a retried completion won't duplicate rows. */
export async function saveAnswerScores(
  userId: string,
  sessionId: string,
  scores: SanitizedAnswerScore[],
  mode: "practice" | "real" = "real",
  options: { excludedFromVerdict?: boolean } = {}
): Promise<void> {
  if (scores.length === 0) return;
  const collection = await getCollection();
  const uid = new ObjectId(userId);
  const sid = new ObjectId(sessionId);
  const now = new Date();
  await collection.bulkWrite(
    scores.map((s) => ({
      updateOne: {
        filter: { userId: uid, sessionId: sid, turnIndex: s.turnIndex },
        update: {
          $setOnInsert: {
            userId: uid,
            sessionId: sid,
            turnIndex: s.turnIndex,
            question: s.question,
            answer: s.answer,
            topic: s.topic,
            topicKey: s.topicKey,
            score: s.score,
            mode,
            ...(options.excludedFromVerdict ? { excludedFromVerdict: true as const } : {}),
            ...(s.feedback ? { feedback: s.feedback } : {}),
            ...(s.tip ? { tip: s.tip } : {}),
            createdAt: now,
          },
        },
        upsert: true,
      },
    }))
  );
}

/** One session's answer scores, scoped to the user, in turn order. */
export async function getAnswerScoresForSession(
  userId: string,
  sessionId: string
): Promise<InterviewAnswerScoreDoc[]> {
  const collection = await getCollection();
  return collection
    .find({ userId: new ObjectId(userId), sessionId: new ObjectId(sessionId) })
    .sort({ turnIndex: 1 })
    .toArray();
}

/** The user's most recent answer scores, newest first. */
export async function getAnswerScoresForUser(
  userId: string,
  limit = 200,
  options: { realOnly?: boolean } = {}
): Promise<InterviewAnswerScoreDoc[]> {
  const collection = await getCollection();
  return collection
    .find({ userId: new ObjectId(userId), ...(options.realOnly ? REAL_ONLY : {}) })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
}

/** Number of answered questions for the user (count only, no text). */
export async function countAnswerScoresForUser(
  userId: string,
  options: { realOnly?: boolean } = {}
): Promise<number> {
  const collection = await getCollection();
  return collection.countDocuments({
    userId: new ObjectId(userId),
    ...(options.realOnly ? REAL_ONLY : {}),
  });
}

/** The user's answers for one topic key, lowest score first. */
export async function getAnswerScoresForTopic(
  userId: string,
  topicKey: string,
  limit = 20
): Promise<InterviewAnswerScoreDoc[]> {
  const collection = await getCollection();
  return collection
    .find({ userId: new ObjectId(userId), topicKey })
    .sort({ score: 1, createdAt: -1 })
    .limit(limit)
    .toArray();
}
