/**
 * MongoDB access for per-answer interview scores (one document per
 * answered question). Every query is scoped by userId.
 *
 * Recommended indexes (not created automatically):
 *   { userId: 1, createdAt: -1 }, { userId: 1, topicKey: 1 },
 *   unique { sessionId: 1, turnIndex: 1 }
 */
import { ObjectId, type Collection } from "mongodb";
import client from "@/lib/mongodb";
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
  createdAt: Date;
}

async function getCollection(): Promise<Collection<InterviewAnswerScoreDoc>> {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<InterviewAnswerScoreDoc>(COLLECTION);
}

/** Idempotent per (sessionId, turnIndex): a retried completion won't duplicate rows. */
export async function saveAnswerScores(
  userId: string,
  sessionId: string,
  scores: SanitizedAnswerScore[]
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
            createdAt: now,
          },
        },
        upsert: true,
      },
    }))
  );
}

/** The user's most recent answer scores, newest first. */
export async function getAnswerScoresForUser(
  userId: string,
  limit = 200
): Promise<InterviewAnswerScoreDoc[]> {
  const collection = await getCollection();
  return collection
    .find({ userId: new ObjectId(userId) })
    .sort({ createdAt: -1 })
    .limit(limit)
    .toArray();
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
