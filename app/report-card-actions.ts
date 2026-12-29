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
import { linkChangesFor, slugShowsMoreThan } from "@/lib/reportCard/link";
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
  /** Active card whose link is off; slug, url and imageUrl are absent. */
  linkOff?: true;
  /** Formats for which saving would change the link. Present whenever the user has a card. */
  linkChangesFor?: NameFormat[];
}

export type ShareResult =
  | {
      success: true;
      slug: string;
      url: string;
      imageUrl: string;
      role: string;
      verifiedAt: string;
      linkChanged: boolean;
      linkChangesFor: NameFormat[];
    }
  | { success: false; error: string; field?: "nameFormat" | "location" | "linkedinUrl"; linkChange?: true };

async function getUserName(userId: string): Promise<string | null> {
  const mongoClient = await client.connect();
  const user = await mongoClient
    .db()
    .collection("users")
    .findOne({ _id: new ObjectId(userId) }, { projection: { name: 1 } });
  return (user?.name as string | undefined) ?? null;
}

export async function getMyReportCardState(): Promise<ReportCardState> {
  let logUserId: string | null = null;
  try {
    if (!(await isReportCardEnabled())) return { shared: false };
    const userId = await getCurrentUserId();
    logUserId = userId;
    if (!userId) return { shared: false };
    const card = await getMyReportCard(userId);
    if (!card) return { shared: false };
    const changes = linkChangesFor(card, await getUserName(userId));
    if (!card.active) return { shared: false, linkChangesFor: changes };
    return {
      shared: true,
      ...(slugShowsMoreThan(card)
        ? { linkOff: true as const }
        : { slug: card.slug, url: profileUrl(card.slug), imageUrl: ogImageUrl(card.slug, card.updatedAt) }),
      role: card.role,
      verifiedAt: new Date(card.verifiedAt).toISOString(),
      settings: {
        nameFormat: card.nameFormat as NameFormat,
        openToWork: card.openToWork,
        location: card.openToWorkNote ?? "",
        linkedinUrl: card.linkedinUrl ?? "",
      },
      linkChangesFor: changes,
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

    const userName = await getUserName(userId);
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
      userName,
      sessions,
      skillTopics,
      questionsCount,
      input: parsed.value,
    });
    if (!snapshot) return { success: false, error: "Not job ready yet" };

    const saved = await upsertReportCard(userId, snapshot, { acceptLinkChange: parsed.value.acceptLinkChange });
    if (!saved.ok) {
      return {
        success: false,
        linkChange: true,
        error: "Saving will change your link. Please confirm and save again.",
      };
    }
    const { slug, replacedSlug } = saved;
    void trackEvent(userId, "report_card_shared");
    revalidatePath(`/u/${slug}`);
    if (replacedSlug) revalidatePath(`/u/${replacedSlug}`);
    return {
      success: true,
      slug,
      url: profileUrl(slug),
      imageUrl: ogImageUrl(slug, saved.updatedAt),
      role: snapshot.role,
      verifiedAt: snapshot.verifiedAt.toISOString(),
      linkChanged: replacedSlug !== undefined,
      linkChangesFor: linkChangesFor(saved, userName),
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
