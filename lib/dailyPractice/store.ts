/**
 * Mongo access for daily practice. Everything is scoped by user id; the day is an IST `YYYY-MM-DD` key.
 * Email addresses are only returned by `listReminderCandidates` and must never be logged.
 */
import { ObjectId, type Db } from "mongodb";
import client from "@/lib/mongodb";
import { isDeleting } from "@/lib/account/marker";
import { ensureAppIndexes } from "@/lib/db/indexes";
import { nextStreak, type StreakState } from "./streak";
import { addIstDays } from "./istDay";
import { MAX_LAPSED_DAYS, REMINDER_WINDOW_DAYS } from "./eligibility";
import type { DailyPracticeStatus } from "@/types/dailyPractice";

export interface PracticeDayDoc {
  userId: ObjectId;
  day: string;
  topic: string;
  question: string;
  status: DailyPracticeStatus;
  answer?: string;
  score?: number;
  feedback?: string;
  createdAt: Date;
  completedAt?: Date;
}

async function getDb(): Promise<Db> {
  const mongoClient = await client.connect();
  const db = mongoClient.db();
  await ensureAppIndexes(db);
  return db;
}

let indexesEnsured: Promise<void> | null = null;

/**
 * Java mode: the Java service creates no indexes, but the unique (userId, day) index is what turns concurrent
 * first views into a duplicate-key race instead of two documents. Memoised per process; never rejects.
 */
export function ensureDailyPracticeIndexes(): Promise<void> {
  if (!indexesEnsured) {
    indexesEnsured = (async () => {
      try {
        const mongoClient = await client.connect();
        await ensureAppIndexes(mongoClient.db());
      } catch {
        // Best-effort, same as Mongo mode where a failed index build does not fail the request.
      }
    })();
  }
  return indexesEnsured;
}

export async function getPracticeDay(userId: string, day: string): Promise<PracticeDayDoc | null> {
  const db = await getDb();
  return db.collection<PracticeDayDoc>("dailyPractice").findOne({ userId: new ObjectId(userId), day });
}

/** Persists the day's question on first view; later calls return the stored one. */
export async function assignPracticeDay(
  userId: string,
  day: string,
  pick: { topic: string; question: string }
): Promise<PracticeDayDoc> {
  const db = await getDb();
  const col = db.collection<PracticeDayDoc>("dailyPractice");
  const uid = new ObjectId(userId);
  try {
    const doc = await col.findOneAndUpdate(
      { userId: uid, day },
      {
        $setOnInsert: {
          userId: uid,
          day,
          topic: pick.topic,
          question: pick.question,
          status: "assigned",
          createdAt: new Date(),
        },
      },
      { upsert: true, returnDocument: "after" }
    );
    if (doc) return doc;
  } catch (error) {
    // Concurrent first views race on the unique (userId, day) index; the winner's doc is the answer.
    if ((error as { code?: number })?.code !== 11000) throw error;
  }
  const doc = await col.findOne({ userId: uid, day });
  if (!doc) throw new Error("Failed to assign daily practice");
  return doc;
}

/** Titles of the user's own topics (projection only), for question picking. */
export async function listTopicTitles(userId: string): Promise<string[]> {
  const db = await getDb();
  const docs = await db
    .collection<{ title?: string }>("topics")
    .find({ userId: new ObjectId(userId) }, { projection: { title: 1 } })
    .toArray();
  return docs.map((d) => d.title ?? "");
}

export async function getStreakDoc(userId: string): Promise<StreakState | null> {
  const db = await getDb();
  const doc = await db
    .collection<{ _id: ObjectId; current: number; best: number; lastDay: string }>("dailyPracticeStreaks")
    .findOne({ _id: new ObjectId(userId) });
  return doc ? { current: doc.current, best: doc.best, lastDay: doc.lastDay } : null;
}

/**
 * Atomic assigned -> completed. Returns the completed doc only to the call that wins the transition,
 * and only that call updates the streak (so repeats and double-clicks never double count).
 */
export async function completePracticeDay(
  userId: string,
  day: string,
  result: { answer: string; score: number; feedback: string }
): Promise<{ doc: PracticeDayDoc; streak: StreakState } | null> {
  const db = await getDb();
  const uid = new ObjectId(userId);
  const doc = await db.collection<PracticeDayDoc>("dailyPractice").findOneAndUpdate(
    { userId: uid, day, status: "assigned" },
    { $set: { status: "completed", ...result, completedAt: new Date() } },
    { returnDocument: "after" }
  );
  if (!doc) return null;
  const prev = await getStreakDoc(userId);
  const streak = nextStreak(prev, day);
  await db
    .collection<{ _id: ObjectId }>("dailyPracticeStreaks")
    .updateOne({ _id: uid }, { $set: { ...streak, updatedAt: new Date() } }, { upsert: true });
  return { doc, streak };
}

export async function getReminderPref(userId: string): Promise<boolean> {
  const db = await getDb();
  const user = await db
    .collection("users")
    .findOne({ _id: new ObjectId(userId) }, { projection: { dailyPracticeReminders: 1 } });
  return user?.dailyPracticeReminders !== false;
}

export async function setReminderPref(userId: string, enabled: boolean): Promise<boolean> {
  const db = await getDb();
  const res = await db
    .collection("users")
    .updateOne({ _id: new ObjectId(userId) }, { $set: { dailyPracticeReminders: enabled } });
  return res.matchedCount === 1;
}

export interface ReminderCandidateRow {
  userId: string;
  email: string;
  dailyPracticeReminders?: boolean;
  emailVerified: unknown;
  lastDay: string;
  completedToday: boolean;
  recentReminderCount: number;
}

/**
 * One page of potential reminder recipients: users whose streak doc `lastDay` is within the lapse window,
 * most recent first. Eligibility is decided by `isReminderEligible`; this only gathers the facts.
 */
export async function listReminderCandidates(
  today: string,
  skip: number,
  pageSize: number
): Promise<{ rows: ReminderCandidateRow[]; exhausted: boolean }> {
  const db = await getDb();
  const streaks = await db
    .collection<{ _id: ObjectId; lastDay: string }>("dailyPracticeStreaks")
    .find({ lastDay: { $gte: addIstDays(today, -MAX_LAPSED_DAYS), $lte: addIstDays(today, -1) } })
    .sort({ lastDay: -1, _id: 1 })
    .skip(skip)
    .limit(pageSize)
    .toArray();
  if (!streaks.length) return { rows: [], exhausted: true };

  const ids = streaks.map((s) => s._id);
  const [users, completed, reminders] = await Promise.all([
    db
      .collection("users")
      .find({ _id: { $in: ids } }, { projection: { email: 1, emailVerified: 1, dailyPracticeReminders: 1, deletingAt: 1 } })
      .toArray(),
    db
      .collection<PracticeDayDoc>("dailyPractice")
      .find({ userId: { $in: ids }, day: today, status: "completed" }, { projection: { userId: 1 } })
      .toArray(),
    db
      .collection<{ userId: ObjectId; day: string }>("dailyPracticeReminders")
      .find(
        { userId: { $in: ids }, day: { $gte: addIstDays(today, -(REMINDER_WINDOW_DAYS - 1)), $lte: today } },
        { projection: { userId: 1 } }
      )
      .toArray(),
  ]);

  const userById = new Map(users.map((u) => [String(u._id), u]));
  const completedSet = new Set(completed.map((c) => String(c.userId)));
  const counts = new Map<string, number>();
  for (const r of reminders) counts.set(String(r.userId), (counts.get(String(r.userId)) ?? 0) + 1);

  const rows: ReminderCandidateRow[] = [];
  for (const s of streaks) {
    const id = String(s._id);
    const u = userById.get(id);
    if (!u || isDeleting(u) || typeof u.email !== "string" || !u.email) continue;
    rows.push({
      userId: id,
      email: u.email,
      emailVerified: u.emailVerified,
      dailyPracticeReminders: typeof u.dailyPracticeReminders === "boolean" ? u.dailyPracticeReminders : undefined,
      lastDay: s.lastDay,
      completedToday: completedSet.has(id),
      recentReminderCount: counts.get(id) ?? 0,
    });
  }
  return { rows, exhausted: streaks.length < pageSize };
}

/** True when this call created the claim (and so may send); false when one already exists for the day. */
export async function claimReminder(userId: string, day: string): Promise<boolean> {
  const db = await getDb();
  try {
    await db
      .collection("dailyPracticeReminders")
      .insertOne({ userId: new ObjectId(userId), day, createdAt: new Date() });
    return true;
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) return false;
    throw error;
  }
}

export async function releaseReminder(userId: string, day: string): Promise<void> {
  const db = await getDb();
  await db.collection("dailyPracticeReminders").deleteOne({ userId: new ObjectId(userId), day });
}
