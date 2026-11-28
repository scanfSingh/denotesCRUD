/**
 * Persists each user's cumulative "what to study next" learning plan -
 * generated from all of their completed mock interview feedback (see
 * lib/interview/insightsGenerator.ts). One document per user (_id ==
 * userId), overwritten each time the plan is (re)generated - there's
 * no history of past plans, just the current one, mirroring the same
 * pattern as lib/interview/resumeStore.ts.
 */
import { ObjectId, type Collection } from "mongodb";
import client from "@/lib/mongodb";
import { normalizeTopicKey } from "./progress";

const COLLECTION = "interviewInsights";

export interface LearningTopic {
  topic: string;
  reason: string;
  priority: "high" | "medium" | "low";
  /** Normalized topic key (see normalizeTopicKey); derived when missing on legacy docs. */
  topicKey?: string;
  /** 2-4 concrete study actions; absent on legacy docs. */
  steps?: string[];
  done?: boolean;
  /** Set for items derived from weak topics with per-answer scores. */
  averageScore?: number;
  answerCount?: number;
}

export interface UserInsightsDoc {
  _id: ObjectId; // == userId
  overallSummary: string;
  topics: LearningTopic[];
  basedOnSessionCount: number;
  generatedAt: Date;
}

async function getCollection(): Promise<Collection<UserInsightsDoc>> {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<UserInsightsDoc>(COLLECTION);
}

export async function getUserInsights(userId: string): Promise<UserInsightsDoc | null> {
  const collection = await getCollection();
  return collection.findOne({ _id: new ObjectId(userId) });
}

export async function saveUserInsights(
  userId: string,
  input: { overallSummary: string; topics: LearningTopic[]; basedOnSessionCount: number }
): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne(
    { _id: new ObjectId(userId) },
    {
      $set: {
        overallSummary: input.overallSummary,
        topics: input.topics,
        basedOnSessionCount: input.basedOnSessionCount,
        generatedAt: new Date(),
      },
    },
    { upsert: true }
  );
}

/** Marks one plan item done/undone. Scoped to the user's own document;
 * returns false when no item matched. */
export async function setInsightItemDone(
  userId: string,
  topicKey: string,
  done: boolean
): Promise<boolean> {
  const collection = await getCollection();
  const res = await collection.updateOne(
    { _id: new ObjectId(userId), "topics.topicKey": topicKey },
    { $set: { "topics.$.done": done } }
  );
  if (res.matchedCount > 0) return true;

  // Legacy plans have no stored topicKey: derive it, backfill, then set done.
  const doc = await collection.findOne({ _id: new ObjectId(userId) });
  if (!doc || !doc.topics.some((t) => !t.topicKey && normalizeTopicKey(t.topic) === topicKey)) {
    return false;
  }
  const topics = doc.topics.map((t) => {
    const key = t.topicKey || normalizeTopicKey(t.topic);
    return { ...t, topicKey: key, ...(key === topicKey ? { done } : {}) };
  });
  await collection.updateOne({ _id: new ObjectId(userId) }, { $set: { topics } });
  return true;
}
