/**
 * First-time funnel events (collection `analyticsEvents`). Document shape is exactly
 * { userId, name, createdAt }: no email, name, IP or free text. `trackEvent` never
 * throws or rejects, so callers can `void` it after their own write succeeded.
 */
import client from "@/lib/mongodb";
import { ensureAppIndexes } from "@/lib/db/indexes";
import { featureFlags } from "@/lib/featureFlags";
import { logWarn } from "@/lib/logger";

export const EVENT_NAMES = ["signup", "cv_uploaded", "report_card_shared", "daily_practice_answered"] as const;
export type EventName = (typeof EVENT_NAMES)[number];

export const ANALYTICS_COLLECTION = "analyticsEvents";

export function isAnalyticsEnabled(): boolean {
  return Boolean(featureFlags.analytics?.enabled);
}

export async function trackEvent(userId: unknown, name: unknown): Promise<void> {
  try {
    if (!isAnalyticsEnabled()) return;
    if (typeof userId !== "string" || !userId.trim()) return;
    if (typeof name !== "string" || !(EVENT_NAMES as readonly string[]).includes(name)) return;
    const mongoClient = await client.connect();
    const db = mongoClient.db();
    await ensureAppIndexes(db);
    await db
      .collection(ANALYTICS_COLLECTION)
      .updateOne({ userId, name }, { $setOnInsert: { createdAt: new Date() } }, { upsert: true });
  } catch (error) {
    // Duplicate-key races are expected and harmless; anything else is logged by scope only.
    if ((error as { code?: number } | null)?.code === 11000) return;
    try {
      logWarn("lib/analytics/events", error, { operation: "trackEvent" });
    } catch {
      // never throw
    }
  }
}
