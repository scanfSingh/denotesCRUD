/**
 * Appends a completed interview's per-answer feedback and tips to the
 * user's matching CV topic pages (`source: "cv"` only). Writes only the
 * "Interview feedback" section (see feedbackSection.ts) with optimistic
 * concurrency on the previous description, so a concurrent user edit is never
 * overwritten. When that description was untouched, the hash of the new one is
 * stored as `cvFeedbackHash`, so the CV cleanup does not count the feedback as
 * an edit. Logs ids and counts only, never text.
 */
import { ObjectId } from "mongodb";
import client from "@/lib/mongodb";
import { logWarn } from "@/lib/logger";
import { scheduleUserContentReindex } from "@/lib/rag/ingest";
import { getInterviewSession } from "@/lib/interview/store";
import { getAnswerScoresForSession } from "@/lib/interview/answerScoreStore";
import { isCvDescriptionUntouched } from "./cvEdits";
import { groupAnswersByCvTopic } from "./cvMatch";
import { sha256Hex } from "./cvPlanner";
import { listCvTopicsForMatching } from "./cvTopicStore";
import { buildFeedbackBlock, upsertFeedbackBlock, type FeedbackBlock } from "./feedbackSection";
import { isInterviewFeedbackEnabled } from "./gates";
import { getFeedbackAppendEnabled } from "./stateStore";

const SCOPE = "lib/jobReady/feedbackStore";
const MAX_ATTEMPTS = 2; // first write plus one retry against the new text

type TopicsCollection = ReturnType<Awaited<ReturnType<typeof getDb>>["collection"]>;

async function getDb() {
  const mongoClient = await client.connect();
  return mongoClient.db();
}

/** Returns true when the topic was changed. Skips (false) after a lost race. */
async function writeBlock(
  topics: TopicsCollection,
  userId: ObjectId,
  topicId: string,
  block: FeedbackBlock,
  context: { sessionId: string }
): Promise<boolean> {
  const _id = new ObjectId(topicId);
  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
    const doc = await topics.findOne(
      { _id, userId, source: "cv" },
      { projection: { description: 1, cvDescriptionHash: 1, cvFeedbackHash: 1 } }
    );
    if (!doc) return false;
    const previous = typeof doc.description === "string" ? doc.description : "";
    const next = upsertFeedbackBlock(previous, block);
    if (next === previous) return false;
    // Never set after a user edit: that would absorb their text into the hash.
    const untouched = isCvDescriptionUntouched({ ...doc, description: previous });

    const result = await topics.updateOne(
      { _id, userId, source: "cv", description: previous },
      {
        $set: {
          description: next,
          updatedAt: new Date(),
          ...(untouched ? { cvFeedbackHash: sha256Hex(next) } : {}),
        },
      }
    );
    if (result.matchedCount > 0) return true;
  }
  logWarn(SCOPE, "Topic changed concurrently; feedback skipped", { ...context, topicId });
  return false;
}

/**
 * Safe to call after every completion: a no-op when the flag or its
 * dependencies are off, the user opted out, the session has no answers, or no
 * answer maps to a CV topic. Re-running for the same session replaces that
 * session's block. Calls scheduleUserContentReindex once when anything changed.
 * Callers wrap it so a failure never affects the interview result.
 */
export async function appendInterviewFeedback(
  userId: string,
  sessionId: string
): Promise<{ updatedTopics: number }> {
  const none = { updatedTopics: 0 };
  if (!isInterviewFeedbackEnabled()) return none;
  if (!(await getFeedbackAppendEnabled(userId))) return none;

  const session = await getInterviewSession(sessionId, userId);
  if (!session) return none;

  const [answers, cvTopics] = await Promise.all([
    getAnswerScoresForSession(userId, sessionId),
    listCvTopicsForMatching(userId),
  ]);
  if (answers.length === 0 || cvTopics.length === 0) return none;

  const { byCvKey } = groupAnswersByCvTopic(answers, cvTopics);
  if (byCvKey.size === 0) return none;

  const date = session.completedAt ?? new Date();
  const db = await getDb();
  const topics = db.collection("topics");
  const uid = new ObjectId(userId);

  let updatedTopics = 0;
  for (const topic of cvTopics) {
    const matched = byCvKey.get(topic.cvKey);
    if (!matched) continue;
    const block = buildFeedbackBlock({
      sessionId,
      date,
      answers: matched.map((a) => ({ score: a.score, feedback: a.feedback, tip: a.tip })),
    });
    if (!block) continue;
    if (await writeBlock(topics, uid, topic.id, block, { sessionId })) updatedTopics += 1;
  }

  if (updatedTopics > 0) scheduleUserContentReindex(userId);
  return { updatedTopics };
}
