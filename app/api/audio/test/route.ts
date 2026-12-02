import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { isCurrentUserAdmin } from "@/app/actions";
import { logError } from "@/lib/logger";

/**
 * Admin-only setup check for the audio API.
 * GET /api/audio/test - booleans only; never returns env values or error text.
 */
export async function GET() {
  try {
    const session = await auth();
    if (!session) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (!(await isCurrentUserAdmin())) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const checks = {
      whisperNode: true, // whisper-node runs locally, no API key needed
      mongodbUri: Boolean(process.env.MONGODB_URI),
      openaiKey: Boolean(process.env.OPENAI_API_KEY),
    };

    return NextResponse.json({
      ready: checks.whisperNode && checks.mongodbUri,
      checks,
    });
  } catch (error) {
    logError("api/audio/test", error, { status: 500 });
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
