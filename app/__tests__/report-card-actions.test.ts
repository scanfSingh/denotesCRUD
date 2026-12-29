/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a), logger: { info: jest.fn(), warn: jest.fn() } }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ findOne: async () => ({ name: "Ada Lovelace" }) }) }) }) },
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
const input = { nameFormat: "full" as const, openToWork: false, location: "", linkedinUrl: "" };
const sessions = (scores: number[]) =>
  scores.map((score, i) => ({ id: `s${i}`, role: "Backend", difficulty: "Medium", score, completedAt: new Date(Date.UTC(2026, 0, 1 + i)) }));
const mock = (f: unknown) => f as jest.Mock;

beforeEach(() => {
  jest.clearAllMocks();
  mock(isReportCardEnabled).mockResolvedValue(true);
  mock(getCurrentUserId).mockResolvedValue(UID);
  mock(countAnswerScoresForUser).mockResolvedValue(10);
  mock(upsertReportCard).mockResolvedValue({ slug: "ada-lovelace-abc" });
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
    expect(res).toMatchObject({ success: true, slug: "ada-lovelace-abc", url: "https://denotes.co.in/u/ada-lovelace-abc" });
    expect(JSON.stringify(res)).not.toContain(UID);
    expect(mock(upsertReportCard).mock.calls[0][1]).toMatchObject({ displayName: "Ada Lovelace", questionsCount: 10 });
    expect(revalidatePath).toHaveBeenCalledWith("/u/ada-lovelace-abc");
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
  it("state is unshared when inactive and omits ids when shared", async () => {
    mock(getMyReportCard).mockResolvedValue({ slug: "a-b", active: false });
    expect(await getMyReportCardState()).toEqual({ shared: false });
    mock(getMyReportCard).mockResolvedValue({
      slug: "a-b", active: true, role: "R", verifiedAt: new Date(), nameFormat: "full", openToWork: true, openToWorkNote: "Pune", linkedinUrl: "",
    });
    const s = await getMyReportCardState();
    expect(s).toMatchObject({ shared: true, slug: "a-b", settings: { location: "Pune", openToWork: true } });
    expect(JSON.stringify(s)).not.toContain(UID);
  });
});
