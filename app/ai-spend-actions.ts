"use server";

import { revalidatePath } from "next/cache";
import { isCurrentUserAdmin } from "./actions";
import { logError } from "@/lib/logger";
import {
  clearCapOverride,
  getEffectiveCap,
  isValidCap,
  setCapOverride,
} from "@/lib/ai/budget";
import { getMonthSpendSummary, monthKey } from "@/lib/ai/spend";
import { AI_PROVIDERS, type AiProvider, type ProviderSpendSummary } from "@/types/aiSpend";

/**
 * Admin server actions behind /admin/ai-spend: month-to-date AI spend per
 * provider against its cap, and cap overrides stored in MongoDB (no redeploy).
 */

const PROVIDER_META: Record<AiProvider, { label: string; billingUrl: string }> = {
  openai: { label: "OpenAI", billingUrl: "platform.openai.com/settings/organization/limits" },
  gemini: { label: "Gemini", billingUrl: "aistudio.google.com" },
  groq: { label: "Groq", billingUrl: "console.groq.com" },
};

function isProvider(value: unknown): value is AiProvider {
  return typeof value === "string" && (AI_PROVIDERS as readonly string[]).includes(value);
}

const microToUsd = (micro: number) => micro / 1_000_000;

export async function getAiSpendDashboard(): Promise<
  | { success: true; month: string; providers: ProviderSpendSummary[] }
  | { success: false; error: string }
> {
  try {
    if (!(await isCurrentUserAdmin())) return { success: false, error: "Unauthorized" };

    const summaries = await getMonthSpendSummary(AI_PROVIDERS);
    const providers: ProviderSpendSummary[] = [];
    for (const s of summaries) {
      const { cap, source } = await getEffectiveCap(s.provider);
      providers.push({
        provider: s.provider,
        label: PROVIDER_META[s.provider].label,
        monthSpendUsd: microToUsd(s.costMicroUsd),
        cap,
        capSource: source,
        requests: s.requests,
        lastMonthUsd: microToUsd(s.lastMonthMicroUsd),
        billingUrl: PROVIDER_META[s.provider].billingUrl,
      });
    }
    return { success: true, month: monthKey(), providers };
  } catch (error) {
    logError("action/getAiSpendDashboard", error);
    return { success: false, error: "Failed to load AI spend" };
  }
}

export async function setAiBudgetCap(
  provider: string,
  valueUsd: number
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    if (!(await isCurrentUserAdmin())) return { success: false, error: "Unauthorized" };
    if (!isProvider(provider)) return { success: false, error: "Unknown provider" };
    if (!isValidCap(valueUsd)) {
      return { success: false, error: "Enter a number from 0 to 10000" };
    }

    await setCapOverride(provider, valueUsd);
    revalidatePath("/admin", "layout");
    return { success: true };
  } catch (error) {
    logError("action/setAiBudgetCap", error);
    return { success: false, error: "Failed to save cap" };
  }
}

/** Removes the admin override so the env or built-in default applies again. */
export async function resetAiBudgetCap(
  provider: string
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    if (!(await isCurrentUserAdmin())) return { success: false, error: "Unauthorized" };
    if (!isProvider(provider)) return { success: false, error: "Unknown provider" };

    await clearCapOverride(provider);
    revalidatePath("/admin", "layout");
    return { success: true };
  } catch (error) {
    logError("action/resetAiBudgetCap", error);
    return { success: false, error: "Failed to reset cap" };
  }
}
