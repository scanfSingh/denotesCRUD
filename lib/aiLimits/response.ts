import { NextResponse } from "next/server";
import { AI_LIMIT_ERROR_CODE } from "@/types/aiLimits";
import type { AiLimitError } from "./guard";

/** 429 response for route handlers. Kept apart from guard.ts so server-action modules never load next/server. */
export function aiLimitResponse(error: AiLimitError): NextResponse {
  const retryAfter = Math.max(1, Math.ceil((error.resetsAt.getTime() - Date.now()) / 1000));
  return NextResponse.json(
    {
      error: error.message,
      code: AI_LIMIT_ERROR_CODE,
      feature: error.feature,
      resetsAt: error.resetsAt.toISOString(),
    },
    { status: 429, headers: { "Retry-After": String(retryAfter) } }
  );
}
