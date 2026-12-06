import crypto from "crypto";
import { NextResponse } from "next/server";
import { featureFlags } from "@/lib/featureFlags";
import { runAnnouncementEmails } from "@/lib/announcements/send";
import { logError } from "@/lib/logger";

export const dynamic = "force-dynamic";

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
  const empty = { ok: true, considered: 0, sent: 0, failed: 0 };
  if (!featureFlags.announcements.enabled) {
    return NextResponse.json({ ...empty, skipped: "flag-off" });
  }
  try {
    // The engine itself skips (and records why) when the email flag is off or email is not configured.
    const result = await runAnnouncementEmails();
    return NextResponse.json(result, { status: result.ok ? 200 : 500 });
  } catch (error) {
    logError("api/cron/announcement-emails", error, { operation: "run" });
    return NextResponse.json({ ...empty, ok: false }, { status: 500 });
  }
}
