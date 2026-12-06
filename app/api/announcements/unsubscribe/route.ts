import { NextResponse } from "next/server";
import { verifyAnnouncementUnsubscribeToken } from "@/lib/announcements/unsubscribeToken";
import { setFeatureEmailPref } from "@/lib/announcements/store";
import { logError } from "@/lib/logger";

export const dynamic = "force-dynamic";

const PAGE_HEADERS = { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" };

function page(title: string, body: string, status: number): Response {
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head><body style="font-family: Arial, sans-serif; max-width: 480px; margin: 48px auto; padding: 0 16px; line-height: 1.6;"><h1 style="font-size: 20px;">${title}</h1><p>${body}</p><p><a href="/">Back to Denotes</a></p></body></html>`;
  return new Response(html, { status, headers: PAGE_HEADERS });
}

/** Returns true when the token was valid and the opt-out was written. */
async function optOut(request: Request): Promise<boolean | "error"> {
  const userId = verifyAnnouncementUnsubscribeToken(new URL(request.url).searchParams.get("t"));
  if (!userId) return false;
  try {
    await setFeatureEmailPref(userId, false);
    return true;
  } catch (error) {
    logError("api/announcements/unsubscribe", error, { operation: "optOut", userId });
    return "error";
  }
}

export async function GET(request: Request) {
  const result = await optOut(request);
  if (result === true) {
    return page(
      "You are unsubscribed",
      "You will no longer get emails about new features. You can turn them back on in the What's new panel.",
      200
    );
  }
  if (result === "error") return page("Something went wrong", "Please try again later.", 500);
  return page("Invalid link", "This unsubscribe link is not valid.", 400);
}

export async function POST(request: Request) {
  const result = await optOut(request);
  if (result === true) return NextResponse.json({ ok: true });
  if (result === "error") return NextResponse.json({ ok: false }, { status: 500 });
  return NextResponse.json({ ok: false }, { status: 400 });
}
