import type { Db, IndexSpecification, CreateIndexesOptions } from "mongodb";
import { logger } from "@/lib/logger";

interface IndexDef {
  collection: string;
  keys: IndexSpecification;
  options?: CreateIndexesOptions;
}

/**
 * Hot-path indexes. `ai_usage`, `ai_spend`, `auth_rate_limits`, `invites` and `sharedTopics`
 * create their own indexes (in their stores or helpers) and are intentionally not repeated here.
 */
export const APP_INDEXES: IndexDef[] = [
  // Only accounts that are being deleted have the field.
  { collection: "users", keys: { deletingAt: 1 }, options: { sparse: true } },
  // Not unique: stored addresses may repeat.
  { collection: "users", keys: { email: 1 } },
  { collection: "interviewAnswerScores", keys: { userId: 1, createdAt: -1 } },
  { collection: "interviewAnswerScores", keys: { userId: 1, topicKey: 1 } },
  // Non-unique: saveAnswerScores upserts on these fields, but without a prior unique
  // index concurrent upserts may already have written duplicates in production.
  { collection: "interviewAnswerScores", keys: { userId: 1, sessionId: 1, turnIndex: 1 } },
  { collection: "interviewSessions", keys: { userId: 1, createdAt: -1 } },
  { collection: "topics", keys: { userId: 1, source: 1, cvKey: 1 } },
  { collection: "topics", keys: { userId: 1, subjectId: 1 } },
  { collection: "notes", keys: { userId: 1 } },
  { collection: "tasks", keys: { userId: 1 } },
  { collection: "tasks", keys: { createdBy: 1 } },
  // getTasks matches userId OR createdBy OR assignedTo; every $or branch needs an index.
  { collection: "tasks", keys: { assignedTo: 1 } },
  { collection: "subjects", keys: { userId: 1, source: 1 } },
  { collection: "reportCards", keys: { slug: 1 }, options: { unique: true } },
  { collection: "reportCards", keys: { userId: 1 }, options: { unique: true } },
  { collection: "dailyPractice", keys: { userId: 1, day: 1 }, options: { unique: true } },
  { collection: "dailyPracticeStreaks", keys: { lastDay: 1 } },
  { collection: "dailyPracticeReminders", keys: { userId: 1, day: 1 }, options: { unique: true } },
  { collection: "dailyPracticeReminders", keys: { createdAt: 1 }, options: { expireAfterSeconds: 30 * 24 * 60 * 60 } },
  { collection: "announcements", keys: { status: 1, publishedAt: -1 } },
  { collection: "announcements", keys: { "email.status": 1, status: 1 } },
  { collection: "announcementEmails", keys: { announcementId: 1, userId: 1 }, options: { unique: true } },
  { collection: "analyticsEvents", keys: { userId: 1, name: 1 }, options: { unique: true } },
  { collection: "analyticsEvents", keys: { name: 1, createdAt: 1 } },
];

let ensured: Promise<void> | null = null;

/**
 * Best-effort, idempotent, memoised per process. Never rejects. Each index is
 * isolated: one failure is logged and the rest still run; the memo is reset so
 * a later call retries.
 */
export function ensureAppIndexes(db: Db): Promise<void> {
  if (ensured) return ensured;
  ensured = (async () => {
    let failed = false;
    for (const def of APP_INDEXES) {
      try {
        await db.collection(def.collection).createIndex(def.keys, def.options ?? {});
      } catch {
        failed = true;
        logger.warn("lib/db/indexes", "Could not ensure index", {
          operation: "ensureAppIndexes",
          collection: def.collection,
        });
      }
    }
    if (failed) ensured = null;
  })().catch(() => {
    ensured = null;
  });
  return ensured;
}

/** Test helper. */
export function __resetAppIndexesForTests(): void {
  ensured = null;
}
