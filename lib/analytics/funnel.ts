/**
 * Growth funnel for the admin overview. Each step counts distinct users whose
 * first event for that step falls inside the window. Interview steps are derived
 * from `interviewSessions` at read time, so they need no events of their own.
 */
import client from "@/lib/mongodb";
import { logError } from "@/lib/logger";
import { ANALYTICS_COLLECTION, isAnalyticsEnabled } from "./events";

export const FUNNEL_WINDOWS = [7, 30] as const;
const DAY_MS = 24 * 60 * 60 * 1000;

export type FunnelStepKey = "signup" | "cv_uploaded" | "interview_started" | "interview_completed";

export interface FunnelStep {
  key: FunnelStepKey;
  label: string;
  count: number;
  /** Percent of the previous step, null when that count is 0 (or this is the first step). */
  fromPrevious: number | null;
  /** Percent of sign-ups, null when sign-ups is 0 (or this is the first step). */
  fromSignup: number | null;
}

export interface FunnelWindow {
  days: number;
  steps: FunnelStep[];
}

export interface FunnelView {
  enabled: boolean;
  windows: FunnelWindow[];
  /** Set when a read failed; `windows` is then empty. */
  failed?: true;
}

/** First-occurrence dates per step (one entry per user). */
export interface FunnelInput {
  signup: Date[];
  cv_uploaded: Date[];
  interview_started: Date[];
  interview_completed: Date[];
}

const STEPS: { key: FunnelStepKey; label: string }[] = [
  { key: "signup", label: "Sign-up" },
  { key: "cv_uploaded", label: "CV uploaded" },
  { key: "interview_started", label: "First interview started" },
  { key: "interview_completed", label: "First interview completed" },
];

/** Rounded percent capped at 100; null when the denominator is 0. */
export function conversion(count: number, base: number): number | null {
  if (!Number.isFinite(base) || base <= 0) return null;
  return Math.min(100, Math.round((count / base) * 100));
}

export function buildFunnel(input: FunnelInput, now: Date): FunnelView {
  const windows = FUNNEL_WINDOWS.map((days) => {
    const since = now.getTime() - days * DAY_MS;
    const counts = STEPS.map(
      ({ key }) =>
        input[key].filter((d) => {
          const t = new Date(d).getTime();
          return Number.isFinite(t) && t >= since && t <= now.getTime();
        }).length
    );
    const steps: FunnelStep[] = STEPS.map(({ key, label }, i) => ({
      key,
      label,
      count: counts[i],
      fromPrevious: i === 0 ? null : conversion(counts[i], counts[i - 1]),
      fromSignup: i === 0 ? null : conversion(counts[i], counts[0]),
    }));
    return { days, steps };
  });
  return { enabled: true, windows };
}

export const DISABLED_FUNNEL: FunnelView = { enabled: false, windows: [] };
export const FAILED_FUNNEL: FunnelView = { enabled: true, windows: [], failed: true };

/** Never throws: when any read fails it is logged and the funnel is marked as failed. */
export async function loadFunnel(now: Date = new Date()): Promise<FunnelView> {
  if (!isAnalyticsEnabled()) return DISABLED_FUNNEL;
  const maxDays = Math.max(...FUNNEL_WINDOWS);
  const since = new Date(now.getTime() - maxDays * DAY_MS);
  try {
    const mongoClient = await client.connect();
    const db = mongoClient.db();

    const firstEvent = async (name: string): Promise<Date[]> => {
      const docs = await db
        .collection(ANALYTICS_COLLECTION)
        .find({ name, createdAt: { $gte: since } }, { projection: { createdAt: 1 } })
        .toArray();
      return docs.map((d) => d.createdAt as Date);
    };

    const firstSession = async (field: "createdAt" | "completedAt", completedOnly: boolean): Promise<Date[]> => {
      const match: Record<string, unknown> = completedOnly
        ? { status: "completed", endedWithoutAnswers: { $ne: true }, completedAt: { $type: "date" } }
        : { createdAt: { $type: "date" } };
      const rows = await db
        .collection("interviewSessions")
        .aggregate<{ first: Date }>([
          { $match: match },
          { $group: { _id: "$userId", first: { $min: `$${field}` } } },
          { $match: { first: { $gte: since } } },
        ])
        .toArray();
      return rows.map((r) => r.first);
    };

    const [users, cv, started, completed] = await Promise.all([
      db
        .collection("users")
        .find({ createdAt: { $gte: since } }, { projection: { createdAt: 1 } })
        .toArray(),
      firstEvent("cv_uploaded"),
      firstSession("createdAt", false),
      firstSession("completedAt", true),
    ]);
    // Sign-ups come from users.createdAt (covers users from before analytics shipped).
    return buildFunnel(
      {
        signup: users.map((u) => u.createdAt as Date),
        cv_uploaded: cv,
        interview_started: started,
        interview_completed: completed,
      },
      now
    );
  } catch (error) {
    logError("lib/analytics/funnel", error, { operation: "loadFunnel" });
    return FAILED_FUNNEL;
  }
}
