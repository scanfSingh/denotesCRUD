import { NextRequest, NextResponse } from "next/server";
import { randomUUID } from "crypto";
import { auth } from "@/lib/auth";
import { chat } from "@/lib/rag/pipeline";
import { logError } from "@/lib/logger";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { aiLimitResponse } from "@/lib/aiLimits/response";
import { AiBudgetError } from "@/lib/ai/budget";
import { aiBudgetResponse } from "@/lib/ai/budgetResponse";
import { featureGateResponse } from "@/lib/featureGate";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * POST /api/rag/chat
 * Body: { message: string, sessionId?: string }
 * Auth: requires a logged-in denotes session (prevents anonymous users
 * from running up the OpenAI bill).
 */
export async function POST(request: NextRequest) {
  let userIdForLog: string | null = null;
  try {
    const session = await auth();
    const userId = (session?.user?.id as string) || null;
    userIdForLog = userId;
    if (!userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const switchedOff = await featureGateResponse("ragChat.enabled");
    if (switchedOff) return switchedOff;

    const body = await request.json();
    const message: string = (body?.message || "").trim();
    if (!message) {
      return NextResponse.json({ error: "'message' is required" }, { status: 400 });
    }

    const sessionId: string = body?.sessionId || randomUUID();

    await enforceAiUse(userId, "rag");

    const result = await chat(userId, sessionId, message);

    return NextResponse.json({
      sessionId,
      answer: result.answer,
      sources: result.sources,
    });
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitResponse(error);
    if (error instanceof AiBudgetError) return aiBudgetResponse(error);
    logError("api/rag/chat", error, { userId: userIdForLog, status: 503 });
    const message = error instanceof Error ? error.message : "Internal server error";
    // Config/connectivity errors (e.g. missing GEMINI_API_KEY/GROQ_API_KEY)
    // are more useful to the caller than a bare 500.
    return NextResponse.json({ error: message }, { status: 503 });
  }
}
