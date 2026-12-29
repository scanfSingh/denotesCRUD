/** @jest-environment node */
const mockLogError = jest.fn();
const mockFindUser = jest.fn();
const mockTrack = jest.fn();
jest.mock("@/lib/analytics/events", () => ({ trackEvent: (...a: unknown[]) => mockTrack(...a) }));
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a), logger: { info: jest.fn(), warn: jest.fn() } }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ findOne: (...a: unknown[]) => mockFindUser(...a) }) }) }) },
}));
jest.mock("@/lib/interview/store", () => ({ getCompletedSessionScores: jest.fn() }));
jest.mock("@/lib/interview/answerScoreStore", () => ({ countAnswerScoresForUser: jest.fn(), getAnswerScoresForUser: jest.fn() }));
jest.mock("@/lib/jobReady/gates", () => ({ isInterviewFeedbackEnabled: jest.fn(() => false) }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/reportCard/enabled", () => ({ isReportCardEnabled: jest.fn() }));
jest.mock("@/lib/reportCard/store", () => ({
  upsertReportCard: jest.fn(),
  deactivateReportCard: jest.fn(),
  getMyReportCard: jest.fn(),
}));

import { ObjectId } from "mongodb";
import { revalidatePath } from "next/cache";
import { getCurrentUserId } from "../actions";
import { getCompletedSessionScores } from "@/lib/interview/store";
import { countAnswerScoresForUser, getAnswerScoresForUser } from "@/lib/interview/answerScoreStore";
import { isInterviewFeedbackEnabled } from "@/lib/jobReady/gates";
import { listCvTopicsForMatching } from "@/lib/jobReady/cvTopicStore";
import { isReportCardEnabled } from "@/lib/reportCard/enabled";
import { deactivateReportCard, getMyReportCard, upsertReportCard } from "@/lib/reportCard/store";
import { getMyReportCardState, shareReportCard, stopSharingReportCard } from "../report-card-actions";

const UID = new ObjectId().toString();
const SLUG = "ada-lovelace-abcdefghi";
const UPDATED = new Date("2026-02-02T00:00:00.000Z");
const IMAGE = `https://denotes.co.in/u/${SLUG}/opengraph-image?v=${UPDATED.getTime().toString(36)}`;
const input = { nameFormat: "full" as const, openToWork: false, location: "", linkedinUrl: "" };
const sessions = (scores: number[]) =>
  scores.map((score, i) => ({ id: `s${i}`, role: "Backend", difficulty: "Medium", score, completedAt: new Date(Date.UTC(2026, 0, 1 + i)) }));
const mock = (f: unknown) => f as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mock(isReportCardEnabled).mockResolvedValue(true);
  mock(getCurrentUserId).mockResolvedValue(UID);
  mock(countAnswerScoresForUser).mockResolvedValue(10);
  mockFindUser.mockResolvedValue({ name: "Ada Lovelace" });
  mock(upsertReportCard).mockResolvedValue({ ok: true, slug: SLUG, slugNameFormat: "full", updatedAt: UPDATED });
});

describe("shareReportCard", () => {
  it("requires a session", async () => {
    mock(getCurrentUserId).mockResolvedValue(null);
    expect(await shareReportCard(input)).toEqual({ success: false, error: "Unauthorized" });
    expect(upsertReportCard).not.toHaveBeenCalled();
  });
  it("refuses when the flag is off", async () => {
    mock(isReportCardEnabled).mockResolvedValue(false);
    expect(await shareReportCard(input)).toEqual({ success: false, error: "Disabled" });
    expect(upsertReportCard).not.toHaveBeenCalled();
  });
  it.each([[[9, 9, 9, 9]], [[7, 7, 7, 7, 7]]])("refuses when not ready (%j) even if the client claims ready", async (scores) => {
    mock(getCompletedSessionScores).mockResolvedValue(sessions(scores));
    const res = await shareReportCard({ ...input, ready: true } as never);
    expect(res).toEqual({ success: false, error: "Not job ready yet" });
    expect(upsertReportCard).not.toHaveBeenCalled();
  });
  it("returns validation errors", async () => {
    const res = await shareReportCard({ ...input, linkedinUrl: "http://evil.com" });
    expect(res).toMatchObject({ success: false, field: "linkedinUrl" });
  });
  it("shares when ready and never returns the userId", async () => {
    mock(getCompletedSessionScores).mockResolvedValue(sessions([8, 8, 9, 9, 8]));
    const res = await shareReportCard(input);
    expect(res).toEqual({
      success: true,
      slug: SLUG,
      url: `https://denotes.co.in/u/${SLUG}`,
      imageUrl: IMAGE,
      role: "Backend",
      verifiedAt: expect.any(String),
      linkChanged: false,
      linkChangesFor: ["first-last-initial", "first"],
    });
    expect(JSON.stringify(res)).not.toContain(UID);
    expect(mock(upsertReportCard).mock.calls[0][1]).toMatchObject({ displayName: "Ada Lovelace", questionsCount: 10 });
    expect(mock(upsertReportCard).mock.calls[0][2]).toEqual({ acceptLinkChange: false });
    expect(mock(revalidatePath).mock.calls).toEqual([[`/u/${SLUG}`]]);
    expect(mockTrack).toHaveBeenCalledWith(UID, "report_card_shared");
  });
  it("asks for confirmation when the link has to change, with no event and no revalidation", async () => {
    mock(getCompletedSessionScores).mockResolvedValue(sessions([8, 8, 9, 9, 8]));
    mock(upsertReportCard).mockResolvedValue({ ok: false, reason: "link-change-required" });
    expect(await shareReportCard({ ...input, nameFormat: "first" })).toEqual({
      success: false,
      linkChange: true,
      error: "Saving will change your link. Please confirm and save again.",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(mockTrack).not.toHaveBeenCalled();
  });
  it("passes the confirmation on and revalidates both links after a change", async () => {
    mock(getCompletedSessionScores).mockResolvedValue(sessions([8, 8, 9, 9, 8]));
    mock(upsertReportCard).mockResolvedValue({
      ok: true, slug: "ada-abcdefghi", slugNameFormat: "first", updatedAt: UPDATED, replacedSlug: SLUG,
    });
    const res = await shareReportCard({ ...input, nameFormat: "first", acceptLinkChange: true });
    expect(mock(upsertReportCard).mock.calls[0][2]).toEqual({ acceptLinkChange: true });
    expect(res).toMatchObject({ success: true, slug: "ada-abcdefghi", linkChanged: true, linkChangesFor: [] });
    const json = JSON.stringify(res);
    for (const s of [SLUG, "slugNameFormat", "replacedSlug", UID]) expect(json).not.toContain(s);
    expect(mock(revalidatePath).mock.calls).toEqual([["/u/ada-abcdefghi"], [`/u/${SLUG}`]]);
  });
});

describe("practice answers are excluded from report card inputs", () => {
  it("counts and reads only real-mode answers", async () => {
    mock(isInterviewFeedbackEnabled).mockReturnValue(true);
    mock(listCvTopicsForMatching).mockResolvedValue([]);
    mock(getAnswerScoresForUser).mockResolvedValue([]);
    mock(getCompletedSessionScores).mockResolvedValue(sessions([8, 8, 9, 9, 8]));
    await shareReportCard(input);
    expect(countAnswerScoresForUser).toHaveBeenCalledWith(UID, { realOnly: true });
    expect(getAnswerScoresForUser).toHaveBeenCalledWith(UID, 200, { realOnly: true });
    mock(isInterviewFeedbackEnabled).mockReturnValue(false);
  });
});

describe("stopSharingReportCard / getMyReportCardState", () => {
  it("requires a session", async () => {
    mock(getCurrentUserId).mockResolvedValue(null);
    expect(await stopSharingReportCard()).toEqual({ success: false, error: "Unauthorized" });
  });
  it("both refuse when the flag is off, without touching the card store", async () => {
    mock(isReportCardEnabled).mockResolvedValue(false);
    expect(await stopSharingReportCard()).toEqual({ success: false, error: "Disabled" });
    expect(await getMyReportCardState()).toEqual({ shared: false });
    expect(deactivateReportCard).not.toHaveBeenCalled();
    expect(getMyReportCard).not.toHaveBeenCalled();
  });
  it("deactivates and revalidates", async () => {
    mock(deactivateReportCard).mockResolvedValue("ada-abc");
    expect(await stopSharingReportCard()).toEqual({ success: true });
    expect(revalidatePath).toHaveBeenCalledWith("/u/ada-abc");
  });
  const stored = {
    slug: SLUG, slugNameFormat: "full", active: true, displayName: "Ada Lovelace", nameFormat: "full", role: "R",
    verifiedAt: new Date(), updatedAt: UPDATED, openToWork: true, openToWorkNote: "Pune", linkedinUrl: "",
  };
  it("has no link changes, and reads no user, without a card", async () => {
    mock(getMyReportCard).mockResolvedValue(null);
    expect(await getMyReportCardState()).toEqual({ shared: false });
    expect(mockFindUser).not.toHaveBeenCalled();
  });
  it("state for a stopped card has only the formats that change the link", async () => {
    mock(getMyReportCard).mockResolvedValue({ ...stored, active: false });
    expect(await getMyReportCardState()).toEqual({ shared: false, linkChangesFor: ["first-last-initial", "first"] });
  });
  it("state for a live card has the versioned image and omits private fields", async () => {
    mock(getMyReportCard).mockResolvedValue(stored);
    const s = await getMyReportCardState();
    expect(s).toEqual({
      shared: true,
      slug: SLUG,
      url: `https://denotes.co.in/u/${SLUG}`,
      imageUrl: IMAGE,
      role: "R",
      verifiedAt: stored.verifiedAt.toISOString(),
      settings: { nameFormat: "full", location: "Pune", openToWork: true, linkedinUrl: "" },
      linkChangesFor: ["first-last-initial", "first"],
    });
    expect(JSON.stringify(s)).not.toContain(UID);
  });
  it("uses the current profile name for the formats that change the link", async () => {
    mock(getMyReportCard).mockResolvedValue({ ...stored, slug: "ada-abcdefghi", displayName: "Ada" });
    mockFindUser.mockResolvedValue({ name: "Ada Lovelace" });
    expect((await getMyReportCardState()).linkChangesFor).toEqual([]);
    mockFindUser.mockResolvedValue({ name: "Grace Hopper" });
    expect((await getMyReportCardState()).linkChangesFor).toEqual(["first-last-initial", "first"]);
  });
  it("state has linkOff and no link when the stored link does not fit the stored format", async () => {
    mock(getMyReportCard).mockResolvedValue({ ...stored, slugNameFormat: undefined, displayName: "Ada", nameFormat: "first" });
    const s = await getMyReportCardState();
    expect(s).toMatchObject({ shared: true, linkOff: true, role: "R", settings: { nameFormat: "first" }, linkChangesFor: ["first-last-initial", "first"] });
    for (const k of ["slug", "url", "imageUrl"]) expect(s).not.toHaveProperty(k);
    expect(JSON.stringify(s)).not.toContain(SLUG);
  });
});
