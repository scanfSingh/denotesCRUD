/** @jest-environment node */
import { fakeSessions } from "@/lib/interview/__testutils__/fakeSessions";

const mockDb = fakeSessions();
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));
jest.mock("@/lib/jobReady/feedbackStore", () => ({ appendInterviewFeedback: jest.fn() }));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn(), generateAnswerFeedback: jest.fn() }));
jest.mock("@/lib/interview/answerScoreStore", () => ({
  saveAnswerScores: jest.fn(),
  getAnswerScoresForSession: async () => [],
}));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: { interview: { progressTracking: true, roundsPractice: true } },
}));
const mockGetFeatureFlags = jest.fn();
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockGetFeatureFlags() }));
jest.mock("@/lib/interview/insightsGenerator", () => ({ generateLearningInsights: jest.fn() }));
jest.mock("@/lib/interview/insightsStore", () => ({ getUserInsights: jest.fn(), saveUserInsights: jest.fn() }));
jest.mock("@/lib/aiLimits/guard", () => ({
  enforceAiUse: jest.fn().mockResolvedValue({ exempt: true }),
  AiLimitError: class AiLimitError extends Error {},
  aiLimitActionResult: jest.fn((e: Error) => ({ success: false, error: e.message })),
  aiBudgetActionResult: jest.fn(),
}));

import { getCurrentUserId as getCurrentUserIdFn } from "../actions";
import { generateAnswerFeedback as genFbFn, generateInterviewTurn as genTurnFn } from "@/lib/interview/generator";
import { enforceAiUse as enforceFn, AiLimitError } from "@/lib/aiLimits/guard";
import { featureFlags } from "@/lib/featureFlags";
import { MESSAGES } from "@/lib/interview/messages";
import { getMyInterviewSessions, retryInterviewAnswer, submitInterviewAnswer } from "../interview-actions";

const getCurrentUserId = getCurrentUserIdFn as jest.Mock;
const genTurn = genTurnFn as jest.Mock;
const genFb = genFbFn as jest.Mock;
const enforce = enforceFn as jest.Mock;
const flags = featureFlags as unknown as { interview: { roundsPractice: boolean } };

const USER = "507f1f77bcf86cd799439011";
const fb = (score: number) => ({ score, right: ["r"], missing: ["m"], strong: ["s"] });

const doc = (over: Record<string, unknown> = {}) =>
  mockDb.add(USER, { round: "technical", mode: "practice", adaptive: true, ...over });

beforeEach(() => {
  jest.clearAllMocks();
  flags.interview.roundsPractice = true;
  // Resolved (DB) flags follow the static ones unless a test overrides them.
  mockGetFeatureFlags.mockImplementation(async () => ({
    interview: { roundsPractice: flags.interview.roundsPractice },
  }));
  getCurrentUserId.mockResolvedValue(USER);
  enforce.mockResolvedValue({ exempt: true });
  mockDb.reset();
});

describe("submitInterviewAnswer practice", () => {
  it("makes one guarded generator call and returns feedback plus next level", async () => {
    const id = doc();
    genTurn.mockResolvedValue({ type: "question", question: "Q2", feedback: fb(9) });
    const res = await submitInterviewAnswer(id, "my answer");
    expect(enforce).toHaveBeenCalledWith(USER, "interview");
    expect(genTurn).toHaveBeenCalledTimes(1);
    expect(genTurn.mock.calls[0][0]).toMatchObject({ round: "technical", mode: "practice", adaptive: true });
    expect(res).toMatchObject({
      success: true,
      done: false,
      question: "Q2",
      feedback: fb(9),
      level: "medium",
      nextLevel: "hard",
      levelTrend: "harder",
    });
    expect(mockDb.read(id).turns).toEqual([
      { question: "Q1", answer: "my answer", feedback: fb(9), attempts: 1, bestScore: 9 },
      { question: "Q2", level: "hard" },
    ]);
  });

  it("keeps going with null feedback when the model gave none", async () => {
    const id = doc();
    genTurn.mockResolvedValue({ type: "question", question: "Q2", feedback: null });
    const res = await submitInterviewAnswer(id, "a");
    expect(res).toMatchObject({ success: true, done: false, question: "Q2", feedback: null, nextLevel: "medium" });
    expect(mockDb.read(id).turns).toEqual([
      { question: "Q1", answer: "a", feedback: null, attempts: 1 },
      { question: "Q2", level: "medium" },
    ]);
  });

  it("does not call the generator when the limit is reached", async () => {
    const id = doc();
    enforce.mockRejectedValue(new (AiLimitError as unknown as new (m: string) => Error)("limit"));
    const res = await submitInterviewAnswer(id, "a");
    expect(res.success).toBe(false);
    expect(genTurn).not.toHaveBeenCalled();
  });

  it("real mode returns no feedback fields", async () => {
    const id = doc({ mode: "real", adaptive: false });
    genTurn.mockResolvedValue({ type: "question", question: "Q2" });
    const res = await submitInterviewAnswer(id, "a");
    expect(res).toEqual({ success: true, done: false, question: "Q2" });
    expect(mockDb.read(id).turns).toEqual([{ question: "Q1", answer: "a" }, { question: "Q2" }]);
  });

  it("real + adaptive moves the level from the hidden score without exposing it", async () => {
    const id = doc({ mode: "real", adaptive: true });
    genTurn.mockResolvedValue({ type: "question", question: "Q2", lastScore: 9 });
    const res = await submitInterviewAnswer(id, "a");
    expect(genTurn).toHaveBeenCalledTimes(1);
    expect(genTurn.mock.calls[0][0]).toMatchObject({ mode: "real", adaptive: true });
    expect(res).toEqual({ success: true, done: false, question: "Q2" });
    expect(mockDb.read(id).turns).toEqual([{ question: "Q1", answer: "a" }, { question: "Q2", level: "hard" }]);
  });

  it("real + adaptive easier on a low hidden score, same when missing", async () => {
    const id = doc({ mode: "real", adaptive: true });
    genTurn.mockResolvedValue({ type: "question", question: "Q2", lastScore: 3 });
    await submitInterviewAnswer(id, "a");
    expect(mockDb.read(id).turns[1]).toEqual({ question: "Q2", level: "easy" });
    genTurn.mockResolvedValue({ type: "question", question: "Q3", lastScore: null });
    const other = doc({ mode: "real", adaptive: true });
    await submitInterviewAnswer(other, "a");
    expect(mockDb.read(other).turns[1]).toEqual({ question: "Q3", level: "medium" });
  });

  it("forces real mode when the flag is off", async () => {
    flags.interview.roundsPractice = false;
    const id = doc();
    genTurn.mockResolvedValue({ type: "question", question: "Q2" });
    const res = await submitInterviewAnswer(id, "a");
    expect(res).toEqual({ success: true, done: false, question: "Q2" });
    expect(genTurn.mock.calls[0][0].mode).toBeUndefined();
  });
});

describe("resolved (DB) flag in actions", () => {
  it("practice behaviour follows the DB flag, not the static one", async () => {
    flags.interview.roundsPractice = false;
    mockGetFeatureFlags.mockResolvedValue({ interview: { roundsPractice: true } });
    const id = doc();
    genTurn.mockResolvedValue({ type: "question", question: "Q2", feedback: fb(9) });
    const res = await submitInterviewAnswer(id, "a");
    expect(res).toMatchObject({ success: true, feedback: fb(9) });
  });

  it("DB off forces the real-mode shape even when the static flag is on", async () => {
    mockGetFeatureFlags.mockResolvedValue({ interview: { roundsPractice: false } });
    const id = doc();
    genTurn.mockResolvedValue({ type: "question", question: "Q2" });
    const res = await submitInterviewAnswer(id, "a");
    expect(res).toEqual({ success: true, done: false, question: "Q2" });
  });

  it("falls back to the static flag when the DB read rejects", async () => {
    flags.interview.roundsPractice = false;
    mockGetFeatureFlags.mockRejectedValue(new Error("db down"));
    const id = doc();
    genTurn.mockResolvedValue({ type: "question", question: "Q2" });
    const res = await submitInterviewAnswer(id, "a");
    expect(res).toEqual({ success: true, done: false, question: "Q2" });
  });
});

describe("retryInterviewAnswer", () => {
  const answered = (over: Record<string, unknown> = {}) =>
    doc({ turns: [{ question: "Q1", answer: "A1", bestScore: 6, attempts: 1 }, { question: "Q2" }], ...over });

  it("makes one guarded feedback-only call and keeps the best score when lower", async () => {
    const id = answered();
    genFb.mockResolvedValue({ feedback: fb(4) });
    const res = await retryInterviewAnswer(id, "better");
    expect(enforce).toHaveBeenCalledWith(USER, "interview");
    expect(genFb).toHaveBeenCalledTimes(1);
    expect(genFb).toHaveBeenCalledWith("Q1", "better", "technical", { deadlineAt: expect.any(Number) });
    expect(genTurn).not.toHaveBeenCalled();
    expect(res).toEqual({ success: true, feedback: fb(4), bestScore: 6 });
    expect(mockDb.read(id).turns[0]).toEqual({ question: "Q1", answer: "A1", bestScore: 6, attempts: 2, feedback: fb(4) });
  });

  it("passes the session round to the feedback call", async () => {
    const id = answered({ round: "behavioral" });
    genFb.mockResolvedValue({ feedback: fb(5) });
    await retryInterviewAnswer(id, "x");
    expect(genFb.mock.calls[0][2]).toBe("behavioral");
  });

  it("raises the best score and stores the matching answer when higher", async () => {
    const id = answered();
    genFb.mockResolvedValue({ feedback: fb(9) });
    const res = await retryInterviewAnswer(id, "much better");
    expect(res).toEqual({ success: true, feedback: fb(9), bestScore: 9 });
    expect(mockDb.read(id).turns[0]).toMatchObject({ answer: "much better", bestScore: 9, attempts: 2 });
  });

  it("returns null feedback without changing stored data", async () => {
    const id = answered();
    const before = mockDb.read(id);
    genFb.mockResolvedValue({ feedback: null });
    const res = await retryInterviewAnswer(id, "x");
    expect(res).toEqual({ success: true, feedback: null, bestScore: 6 });
    expect(mockDb.read(id)).toEqual(before);
  });

  it("refuses a time-up session before any AI call or write", async () => {
    const id = answered({ createdAt: new Date(Date.now() - 31 * 60_000) });
    const before = mockDb.read(id);
    const res = await retryInterviewAnswer(id, "x");
    expect(res).toEqual({ success: false, error: "Time is up", code: "TIME_UP" });
    expect(enforce).not.toHaveBeenCalled();
    expect(genFb).not.toHaveBeenCalled();
    expect(mockDb.read(id)).toEqual(before);
  });

  it("refuses a completed session with the finished text (was: the ended error) and no AI call", async () => {
    const id = answered({ status: "completed" });
    const res = await retryInterviewAnswer(id, "x");
    expect(res).toEqual({ success: false, error: MESSAGES.alreadyFinished, code: "ALREADY_FINISHED" });
    expect(enforce).not.toHaveBeenCalled();
    expect(genFb).not.toHaveBeenCalled();
  });

  it("rejects real mode and completed sessions without an AI call", async () => {
    const id = answered({ mode: "real" });
    expect((await retryInterviewAnswer(id, "x")).success).toBe(false);
    const finished = answered({ status: "completed" });
    expect((await retryInterviewAnswer(finished, "x")).success).toBe(false);
    expect(enforce).not.toHaveBeenCalled();
    expect(genFb).not.toHaveBeenCalled();
  });

  it("does not call the generator when the limit is reached", async () => {
    const id = answered();
    enforce.mockRejectedValue(new (AiLimitError as unknown as new (m: string) => Error)("limit"));
    expect((await retryInterviewAnswer(id, "x")).success).toBe(false);
    expect(genFb).not.toHaveBeenCalled();
  });
});

describe("getMyInterviewSessions", () => {
  it("defaults round and mode for old sessions", async () => {
    doc({ round: undefined, mode: undefined, adaptive: undefined });
    const res = await getMyInterviewSessions();
    expect(res[0]).toMatchObject({ round: "technical", mode: "real" });
  });
});
