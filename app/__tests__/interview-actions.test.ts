/** @jest-environment node */
import { fakeSessions } from "@/lib/interview/__testutils__/fakeSessions";

const mockDb = fakeSessions();
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));
jest.mock("@/lib/ai/budget", () => ({
  ...jest.requireActual("@/lib/ai/budget"),
  getConfirmedProviders: jest.fn(async () => ({ ok: true, providers: ["gemini"] })),
}));
jest.mock("@/lib/jobReady/feedbackStore", () => ({ appendInterviewFeedback: jest.fn() }));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn(), generateFinalReport: jest.fn() }));
jest.mock("@/lib/interview/answerScoreStore", () => ({
  saveAnswerScores: jest.fn(),
  getAnswerScoresForSession: async () => [],
}));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { interview: { progressTracking: true } } }));
jest.mock("@/lib/interview/insightsGenerator", () => ({ generateLearningInsights: jest.fn() }));
jest.mock("@/lib/interview/insightsStore", () => ({ getUserInsights: jest.fn(), saveUserInsights: jest.fn() }));

import { getCurrentUserId as getCurrentUserIdFn } from "../actions";
import { generateFinalReport, generateInterviewTurn } from "@/lib/interview/generator";
import * as scoreStoreModule from "@/lib/interview/answerScoreStore";
import { featureFlags } from "@/lib/featureFlags";
import { endInterviewEarly, getMyInterviewDetail, getMyInterviewSessions, submitInterviewAnswer } from "../interview-actions";

// The daily AI limit is covered in lib/aiLimits and the *-limit tests; here it never blocks.
jest.mock("@/lib/aiLimits/guard", () => ({
  enforceAiUse: jest.fn().mockResolvedValue({ exempt: true }),
  AiLimitError: class AiLimitError extends Error {},
  aiLimitResponse: jest.fn(),
  aiLimitActionResult: jest.fn(),
}));


const getCurrentUserId = getCurrentUserIdFn as jest.Mock;
const finalReport = generateFinalReport as jest.Mock;
const scoreStore = scoreStoreModule as unknown as Record<string, jest.Mock>;
const flagsObj = featureFlags as unknown as { interview: { progressTracking: boolean } };

const USER = "507f1f77bcf86cd799439012";
const OTHER = "507f1f77bcf86cd799439013";
const feedback = { summary: "ok", strengths: ["a"], improvements: ["b"], score: 8 };
/** Started long ago, so the next answer is the last one. */
const add = (over: Record<string, unknown> = {}) =>
  mockDb.add(USER, { resumeText: "SECRET", createdAt: new Date("2025-01-01T00:00:00Z"), ...over });

beforeEach(() => {
  jest.clearAllMocks();
  mockDb.reset();
  getCurrentUserId.mockResolvedValue(USER);
  finalReport.mockResolvedValue({ ok: true, report: feedback });
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("endInterviewEarly", () => {
  it("skips the LLM and stores no feedback when nothing was answered", async () => {
    const id = add({ turns: [{ question: "Q1" }, { question: "Q2", answer: "  " }] });
    expect(await endInterviewEarly(id)).toEqual({ success: true, noAnswers: true });
    expect(finalReport).not.toHaveBeenCalled();
    expect(mockDb.read(id)).toMatchObject({ status: "completed", endedWithoutAnswers: true });
    expect(mockDb.read(id)).not.toHaveProperty("feedback");
  });

  it("still generates feedback when there is an answered turn", async () => {
    const id = add({ turns: [{ question: "Q1", answer: "A" }, { question: "Q2" }] });
    expect(await endInterviewEarly(id)).toEqual({ success: true, feedback, detail: expect.objectContaining({ id, feedback }) });
    expect(finalReport).toHaveBeenCalledTimes(1);
    expect(generateInterviewTurn).not.toHaveBeenCalled();
    expect(mockDb.read(id)).toMatchObject({ status: "completed", feedback });
    expect(mockDb.read(id)).not.toHaveProperty("endedWithoutAnswers");
  });
});

describe("getMyInterviewSessions", () => {
  it("maps endedWithoutAnswers", async () => {
    add({ status: "completed", endedWithoutAnswers: true });
    const res = await getMyInterviewSessions();
    expect(res[0].endedWithoutAnswers).toBe(true);
    expect(res[0].score).toBeUndefined();
  });

  it.each([["Backend", true], ["Software Engineer", false], [" ", false]])("says whether the role %p was given", async (role, roleGiven) => {
    add({ role });
    expect((await getMyInterviewSessions())[0]).toMatchObject({ role, roleGiven });
  });

  it("treats any role of an interview with a stored minimum as given", async () => {
    add({ role: "Software Engineer", minAnswersForVerdict: 5 });
    expect((await getMyInterviewSessions())[0].roleGiven).toBe(true);
  });
});

describe("getMyInterviewDetail", () => {
  it("returns null without touching the DB when unauthenticated", async () => {
    const id = add({ status: "completed", feedback });
    getCurrentUserId.mockResolvedValue(null);
    const connect = jest.spyOn(mockDb.client, "connect");
    expect(await getMyInterviewDetail(id)).toBeNull();
    expect(connect).not.toHaveBeenCalled();
    connect.mockRestore();
  });

  it("returns null for an invalid id without touching the DB", async () => {
    const connect = jest.spyOn(mockDb.client, "connect");
    expect(await getMyInterviewDetail("nope")).toBeNull();
    expect(connect).not.toHaveBeenCalled();
    connect.mockRestore();
  });

  it("scopes the lookup by the session user and returns null when not found", async () => {
    expect(await getMyInterviewDetail("507f1f77bcf86cd799439011")).toBeNull();
    expect(await getMyInterviewDetail(mockDb.add(OTHER, { status: "completed", feedback }))).toBeNull();
  });

  it("returns null for in-progress or feedback-less sessions", async () => {
    expect(await getMyInterviewDetail(add({ feedback }))).toBeNull();
    expect(await getMyInterviewDetail(add({ status: "completed" }))).toBeNull();
  });

  it("returns detail without resume text for an owned completed session", async () => {
    const id = add({ status: "completed", feedback, turns: [{ question: "Q1", answer: "A1" }] });
    const res = await getMyInterviewDetail(id);
    expect(res?.feedback.score).toBe(8);
    expect(res?.turns).toEqual([{ question: "Q1", answer: "A1" }]);
    expect(JSON.stringify(res)).not.toContain("SECRET");
  });
});

describe("answer score persistence", () => {
  const answerScores = [
    { turn: 1, topic: "React", score: 4 },
    { turn: 7, topic: "Ghost", score: 9 },
  ];

  beforeEach(() => {
    flagsObj.interview.progressTracking = true;
    scoreStore.saveAnswerScores.mockResolvedValue(undefined);
    finalReport.mockResolvedValue({ ok: true, report: { ...feedback, answerScores } });
  });

  it("saves sanitized scores when an interview finishes naturally", async () => {
    const id = add();
    const res = await submitInterviewAnswer(id, "my answer");
    expect(res).toMatchObject({ success: true, done: true, feedback });
    expect(res).not.toHaveProperty("feedback.answerScores");
    expect(scoreStore.saveAnswerScores).toHaveBeenCalledWith(
      USER,
      id,
      [expect.objectContaining({ turnIndex: 0, question: "Q1", answer: "my answer", topic: "React", score: 4 })],
      "real"
    );
  });

  it("does not save when the flag is off", async () => {
    flagsObj.interview.progressTracking = false;
    expect(await submitInterviewAnswer(add(), "a")).toMatchObject({ success: true, done: true });
    expect(scoreStore.saveAnswerScores).not.toHaveBeenCalled();
  });

  it("still completes when saving scores rejects", async () => {
    scoreStore.saveAnswerScores.mockRejectedValue(new Error("db down"));
    await expect(submitInterviewAnswer(add(), "a")).resolves.toMatchObject({ success: true, done: true });
  });

  it("saves on early end with answers", async () => {
    await endInterviewEarly(add({ turns: [{ question: "Q1", answer: "A" }, { question: "Q2" }] }));
    expect(scoreStore.saveAnswerScores).toHaveBeenCalledTimes(1);
  });

  it("an unusable report now leaves the interview unfinished (no score-0 result) and saves no scores", async () => {
    finalReport.mockResolvedValue({ ok: false, requestSent: true });
    const id = add({ turns: [{ question: "Q1", answer: "A" }] });
    expect(await endInterviewEarly(id)).toMatchObject({ success: false, code: "SCORING_FAILED" });
    expect(mockDb.read(id).status).toBe("in_progress");
    expect(mockDb.read(id)).not.toHaveProperty("feedback");
    await endInterviewEarly(add());
    expect(scoreStore.saveAnswerScores).not.toHaveBeenCalled();
  });
});
