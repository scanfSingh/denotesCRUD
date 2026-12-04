import { NextResponse } from "next/server";
import { AI_BUDGET_ERROR_CODE } from "@/types/aiSpend";
import type { AiBudgetError } from "./budget";

/** 503 response for route handlers. Kept apart from budget.ts so server-action modules never load next/server. */
export function aiBudgetResponse(error: AiBudgetError): NextResponse {
  const retryAfter = Math.max(1, Math.ceil((error.resetsAt.getTime() - Date.now()) / 1000));
  return NextResponse.json(
    { error: error.message, code: AI_BUDGET_ERROR_CODE },
    { status: 503, headers: { "Retry-After": String(retryAfter) } }
  );
}
