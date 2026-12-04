import { isCurrentUserAdmin } from "@/app/actions";
import { AI_LIMIT_ERROR_CODE, type AiFeature, type AiLimitInfo } from "@/types/aiLimits";
import { AI_FEATURE_LABELS, getAiLimit } from "./config";
import { decrementUsage, incrementUsage } from "./store";
import { AiBudgetError, enforceAiBudget } from "@/lib/ai/budget";
import { AI_BUDGET_ERROR_CODE } from "@/types/aiSpend";

export function nextUtcMidnight(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1));
}

export function aiLimitMessage(feature: AiFeature): string {
  return `You've reached today's limit for ${AI_FEATURE_LABELS[feature]}. It resets at 00:00 UTC.`;
}

export class AiLimitError extends Error {
  readonly code = AI_LIMIT_ERROR_CODE;
  constructor(
    readonly feature: AiFeature,
    readonly limit: number,
    readonly resetsAt: Date
  ) {
    super(aiLimitMessage(feature));
    this.name = "AiLimitError";
  }
}

/**
 * Counts one paid-AI request for the signed-in user and throws AiLimitError
 * once today's limit is exceeded. Admins are exempt. Fails closed: a counter
 * store error propagates so the paid call is never made unmetered.
 * Call after auth and input validation, before the paid call.
 */
export async function enforceAiLimit(
  userId: string,
  feature: AiFeature,
  now: Date = new Date()
): Promise<AiLimitInfo> {
  if (await isCurrentUserAdmin()) return { exempt: true };

  const limit = getAiLimit(feature);
  const resetsAt = nextUtcMidnight(now);
  const day = now.toISOString().slice(0, 10);
  const used = await incrementUsage(userId, feature, day, resetsAt);
  if (used > limit) throw new AiLimitError(feature, limit, resetsAt);
  return { limit, used, remaining: limit - used };
}

/** Result shape for server actions. */
export function aiLimitActionResult(error: AiLimitError): {
  success: false;
  error: string;
  code: typeof AI_LIMIT_ERROR_CODE;
} {
  return { success: false, error: error.message, code: AI_LIMIT_ERROR_CODE };
}

/**
 * Daily limit, then monthly budget. A request blocked by the budget made no
 * paid call, so the daily counter increment is refunded (best-effort).
 * Call after auth and input validation, before the paid call.
 */
export async function enforceAiUse(
  userId: string,
  feature: AiFeature,
  now: Date = new Date()
): Promise<AiLimitInfo> {
  const info = await enforceAiLimit(userId, feature, now);
  try {
    await enforceAiBudget(feature, now);
  } catch (error) {
    if (error instanceof AiBudgetError && !info.exempt) {
      await decrementUsage(userId, feature, now.toISOString().slice(0, 10));
    }
    throw error;
  }
  return info;
}

/** Result shape for server actions. */
export function aiBudgetActionResult(error: AiBudgetError): {
  success: false;
  error: string;
  code: typeof AI_BUDGET_ERROR_CODE;
} {
  return { success: false, error: error.message, code: AI_BUDGET_ERROR_CODE };
}
