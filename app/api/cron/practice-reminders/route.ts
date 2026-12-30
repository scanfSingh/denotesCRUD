import crypto from "crypto";
import { NextResponse } from "next/server";
import { runPendingDeletions } from "@/lib/account/deletion";
import { featureFlags } from "@/lib/featureFlags";
import { isEmailConfigured } from "@/lib/email";
import { runPracticeReminders } from "@/lib/dailyPractice/reminders";
import { logError } from "@/lib/logger";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function isAuthorized(request: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const header = request.headers.get("authorization") ?? "";
  const a = crypto.createHash("sha256").update(header).digest();
  const b = crypto.createHash("sha256").update(`Bearer ${secret}`).digest();
  return crypto.timingSafeEqual(a, b);
}

export async function GET(request: Request) {
  if (!isAuthorized(request)) {
    return NextResponse.json({ ok: false, error: "Unauthorized" }, { status: 401 });
  }
  // Account deletions are finished whatever the reminder settings are. Never throws.
  await runPendingDeletions();
  const empty = { ok: true, considered: 0, sent: 0, failed: 0 };
  if (!featureFlags.dailyPractice.enabled || !featureFlags.dailyPractice.reminders) {
    return NextResponse.json({ ...empty, skipped: "flag-off" });
  }
  if (!isEmailConfigured()) {
    return NextResponse.json({ ...empty, skipped: "email-not-configured" });
  }
  try {
    return NextResponse.json(await runPracticeReminders());
  } catch (error) {
    logError("api/cron/practice-reminders", error, { operation: "run" });
    return NextResponse.json({ ...empty, ok: false }, { status: 500 });
  }
}
