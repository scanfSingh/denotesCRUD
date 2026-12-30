import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { auth } from "@/lib/auth";
import { getUserResume } from "@/lib/interview/resumeStore";
import { planCv, runBatch } from "@/lib/jobReady/generation";
import { acquireLock, getState, releaseLock } from "@/lib/jobReady/stateStore";
import { isAiConfigured, isJobReadyEnabled, loadJobReadyView } from "@/lib/jobReady/view";
import { logError } from "@/lib/logger";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { aiLimitResponse } from "@/lib/aiLimits/response";
import { AiBudgetError } from "@/lib/ai/budget";
import { aiDeadline } from "@/lib/ai/deadline";
import { aiBudgetResponse } from "@/lib/ai/budgetResponse";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * POST /api/job-ready/cv/generate
 * Advances the user's CV generation by one short step: re-plans from the
 * stored CV when there is no usable plan (`plan_failed`, or "Create topics"
 * on a CV stored elsewhere), otherwise writes notes for up to 3 pending
 * items. Guarded by a lock so two tabs cannot double-insert. Idempotent:
 * call again until the returned status is done, partial or plan_failed.
 */
export async function POST() {
  const startedAt = Date.now();
  let logUserId: string | null = null;
  try {
    const session = await auth();
    const userId = (session?.user?.id as string) || null;
    if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    logUserId = userId;
    if (!isJobReadyEnabled()) return NextResponse.json({ error: "Disabled" }, { status: 404 });
    if (!isAiConfigured()) {
      return NextResponse.json({ error: "AI isn't configured on this deployment." }, { status: 503 });
    }

    const state = await getState(userId);
    const needsPlan = !state?.generation || state.generation.status === "plan_failed";

    if (needsPlan) {
      const resume = await getUserResume(userId);
      if (!resume) return NextResponse.json({ view: await loadJobReadyView(userId) });
      // Re-planning has no generation doc to lock on first run; the daily
      // cap and cooldown already bound how often this can happen.
      if (state?.generation && !(await acquireLock(userId))) {
        return NextResponse.json({ view: await loadJobReadyView(userId) });
      }
      try {
        await enforceAiUse(userId, "cv");
        await planCv(userId, resume.resumeText, resume.contentHash ?? "", { deadlineAt: aiDeadline(startedAt) });
      } finally {
        await releaseLock(userId);
      }
    } else {
      if (!(await acquireLock(userId))) {
        return NextResponse.json({ view: await loadJobReadyView(userId) });
      }
      try {
        await enforceAiUse(userId, "cv");
        await runBatch(userId, { deadlineAt: aiDeadline(startedAt) });
      } finally {
        await releaseLock(userId);
      }
    }

    revalidatePath("/topics");
    return NextResponse.json({ view: await loadJobReadyView(userId) });
  } catch (error) {
    if (error instanceof AiLimitError) return aiLimitResponse(error);
    if (error instanceof AiBudgetError) return aiBudgetResponse(error);
    logError("api/job-ready/cv/generate", error, { userId: logUserId, status: 500 });
    return NextResponse.json({ error: "Something went wrong creating your topics." }, { status: 500 });
  }
}
