"use server";

import { revalidatePath } from "next/cache";
import { ObjectId } from "mongodb";
import client from "@/lib/mongodb";
import { getCurrentUserId } from "./actions";
import { logError } from "@/lib/logger";
import { trackEvent } from "@/lib/analytics/events";
import { getCompletedSessionScores } from "@/lib/interview/store";
import { countAnswerScoresForUser, getAnswerScoresForUser } from "@/lib/interview/answerScoreStore";
import { getWeakThreshold } from "@/lib/interview/progress";
import { isInterviewFeedbackEnabled } from "@/lib/jobReady/gates";
import { listCvTopicsForMatching } from "@/lib/jobReady/cvTopicStore";
import { computeCvStats } from "@/lib/jobReady/readiness";
import { isReportCardEnabled } from "@/lib/reportCard/enabled";
import { validateShareInput } from "@/lib/reportCard/validate";
import { buildSnapshot } from "@/lib/reportCard/snapshot";
import { deactivateReportCard, getMyReportCard, upsertReportCard } from "@/lib/reportCard/store";
import { ogImageUrl, profileUrl } from "@/lib/reportCard/urls";
import type { MyReportCardSettings, NameFormat, ShareInput } from "@/lib/reportCard/types";

/**
 * Server actions behind "Share my report card". Scoped to the signed-in user and
 * gated by `jobReady.reportCard`. The verdict is always recomputed here from the
 * stored sessions; nothing the client sends is trusted. Never returns the userId.
 */

export interface ReportCardState {
  shared: boolean;
  slug?: string;
  url?: string;
  imageUrl?: string;
  role?: string;
  verifiedAt?: string;
  settings?: MyReportCardSettings;
}

export type ShareResult =
  | { success: true; slug: string; url: string; imageUrl: string; role: string; verifiedAt: string }
  | { success: false; error: string; field?: "nameFormat" | "location" | "linkedinUrl" };

export async function getMyReportCardState(): Promise<ReportCardState> {
  let logUserId: string | null = null;
  try {
    if (!(await isReportCardEnabled())) return { shared: false };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { shared: false };
    const card = await getMyReportCard(userId);
    if (!card || !card.active) return { shared: false };
    return {
      shared: true,
      slug: card.slug,
      url: profileUrl(card.slug),
      imageUrl: ogImageUrl(card.slug),
      role: card.role,
      verifiedAt: new Date(card.verifiedAt).toISOString(),
      settings: {
        nameFormat: card.nameFormat as NameFormat,
        openToWork: card.openToWork,
        location: card.openToWorkNote ?? "",
        linkedinUrl: card.linkedinUrl ?? "",
      },
    };
  } catch (error) {
    logError("action/getMyReportCardState", error, { userId: logUserId });
    return { shared: false };
  }
}

export async function shareReportCard(input: ShareInput): Promise<ShareResult> {
  let logUserId: string | null = null;
  try {
    if (!(await isReportCardEnabled())) return { success: false, error: "Disabled" };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };

    const parsed = validateShareInput(input);
    if (!parsed.ok) return { success: false, error: parsed.error, field: parsed.field };

    const mongoClient = await client.connect();
    const user = await mongoClient
      .db()
      .collection("users")
      .findOne({ _id: new ObjectId(userId) }, { projection: { name: 1 } });

    const [sessions, questionsCount] = await Promise.all([
      getCompletedSessionScores(userId),
      countAnswerScoresForUser(userId, { realOnly: true }),
    ]);

    let skillTopics: { title: string; average: number | null }[] = [];
    if (isInterviewFeedbackEnabled()) {
      const [cvTopics, answers] = await Promise.all([listCvTopicsForMatching(userId), getAnswerScoresForUser(userId, 200, { realOnly: true })]);
      const cv = computeCvStats(cvTopics, answers, getWeakThreshold());
      skillTopics = cv.topics
        .filter((t) => t.answerCount > 0)
        .map((t) => ({ title: t.title, average: cv.rawAverages.get(t.cvKey) ?? null }));
    }

    const snapshot = buildSnapshot({
      userName: (user?.name as string | undefined) ?? null,
      sessions,
      skillTopics,
      questionsCount,
      input: parsed.value,
    });
    if (!snapshot) return { success: false, error: "Not job ready yet" };

    const { slug } = await upsertReportCard(userId, snapshot);
    void trackEvent(userId, "report_card_shared");
    revalidatePath(`/u/${slug}`);
    return {
      success: true,
      slug,
      url: profileUrl(slug),
      imageUrl: ogImageUrl(slug),
      role: snapshot.role,
      verifiedAt: snapshot.verifiedAt.toISOString(),
    };
  } catch (error) {
    logError("action/shareReportCard", error, { userId: logUserId });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}

export async function stopSharingReportCard(): Promise<{ success: boolean; error?: string }> {
  let logUserId: string | null = null;
  try {
    if (!(await isReportCardEnabled())) return { success: false, error: "Disabled" };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { success: false, error: "Unauthorized" };
    const slug = await deactivateReportCard(userId);
    if (slug) revalidatePath(`/u/${slug}`);
    return { success: true };
  } catch (error) {
    logError("action/stopSharingReportCard", error, { userId: logUserId });
    return { success: false, error: "Something went wrong. Please try again." };
  }
}
