jest.mock("../actions", () => ({ getCurrentUserId: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/jobReady/feedbackStore", () => ({ appendInterviewFeedback: jest.fn() }));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn(), generateAnswerFeedback: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({
  getInterviewSession: jest.fn(),
  appendQuestion: jest.fn(),
  answerLastTurn: jest.fn(),
  completeInterviewSession: jest.fn(),
  completeInterviewWithoutFeedback: jest.fn(),
  listInterviewSessions: jest.fn(),
  isInterviewTimeUp: jest.fn().mockReturnValue(false),
  getCompletedInterviewFeedbacks: jest.fn(),
  recordTurnFeedback: jest.fn(),
  setTurnBest: jest.fn(),
}));
jest.mock("@/lib/interview/answerScoreStore", () => ({ saveAnswerScores: jest.fn() }));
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
import * as storeModule from "@/lib/interview/store";
import { enforceAiUse as enforceFn, AiLimitError } from "@/lib/aiLimits/guard";
import { featureFlags } from "@/lib/featureFlags";
import { getMyInterviewSessions, retryInterviewAnswer, submitInterviewAnswer } from "../interview-actions";

const getCurrentUserId = getCurrentUserIdFn as jest.Mock;
const genTurn = genTurnFn as jest.Mock;
const genFb = genFbFn as jest.Mock;
const enforce = enforceFn as jest.Mock;
const store = storeModule as unknown as Record<string, jest.Mock>;
const flags = featureFlags as unknown as { interview: { roundsPractice: boolean } };

const ID = "507f1f77bcf86cd799439011";
const fb = (score: number) => ({ score, right: ["r"], missing: ["m"], strong: ["s"] });

function doc(over: Record<string, unknown> = {}) {
  return {
    _id: { toString: () => ID },
    resumeText: "x",
    skills: [],
    role: "Dev",
    difficulty: "medium",
    durationMinutes: 30,
    status: "in_progress",
    turns: [{ question: "Q1" }],
    round: "technical",
    mode: "practice",
    adaptive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...over,
  };
}

beforeEach(() => {
  jest.clearAllMocks();
  flags.interview.roundsPractice = true;
  // Resolved (DB) flags follow the static ones unless a test overrides them.
  mockGetFeatureFlags.mockImplementation(async () => ({
    interview: { roundsPractice: flags.interview.roundsPractice },
  }));
  getCurrentUserId.mockResolvedValue("user1");
  enforce.mockResolvedValue({ exempt: true });
  store.isInterviewTimeUp.mockReturnValue(false);
});

describe("submitInterviewAnswer practice", () => {
  it("makes one guarded generator call and returns feedback plus next level", async () => {
    store.getInterviewSession.mockResolvedValue(doc());
    genTurn.mockResolvedValue({ type: "question", question: "Q2", feedback: fb(9) });
    const res = await submitInterviewAnswer(ID, "my answer");
    expect(enforce).toHaveBeenCalledWith("user1", "interview");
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
    expect(store.setTurnBest).toHaveBeenCalledWith(ID, 0, 9);
    expect(store.appendQuestion).toHaveBeenCalledWith(ID, "Q2", "hard");
  });

  it("keeps going with null feedback when the model gave none", async () => {
    store.getInterviewSession.mockResolvedValue(doc());
    genTurn.mockResolvedValue({ type: "question", question: "Q2", feedback: null });
    const res = await submitInterviewAnswer(ID, "a");
    expect(res).toMatchObject({ success: true, done: false, question: "Q2", feedback: null, nextLevel: "medium" });
    expect(store.setTurnBest).not.toHaveBeenCalled();
    expect(store.appendQuestion).toHaveBeenCalledWith(ID, "Q2", "medium");
  });

  it("does not call the generator when the limit is reached", async () => {
    store.getInterviewSession.mockResolvedValue(doc());
    enforce.mockRejectedValue(new (AiLimitError as unknown as new (m: string) => Error)("limit"));
    const res = await submitInterviewAnswer(ID, "a");
    expect(res.success).toBe(false);
    expect(genTurn).not.toHaveBeenCalled();
  });

  it("real mode returns no feedback fields", async () => {
    store.getInterviewSession.mockResolvedValue(doc({ mode: "real", adaptive: false }));
    genTurn.mockResolvedValue({ type: "question", question: "Q2" });
    const res = await submitInterviewAnswer(ID, "a");
    expect(res).toEqual({ success: true, done: false, question: "Q2" });
    expect(store.recordTurnFeedback).not.toHaveBeenCalled();
    expect(store.appendQuestion).toHaveBeenCalledWith(ID, "Q2");
  });

  it("real + adaptive moves the level from the hidden score without exposing it", async () => {
    store.getInterviewSession.mockResolvedValue(doc({ mode: "real", adaptive: true }));
    genTurn.mockResolvedValue({ type: "question", question: "Q2", lastScore: 9 });
    const res = await submitInterviewAnswer(ID, "a");
    expect(genTurn).toHaveBeenCalledTimes(1);
    expect(genTurn.mock.calls[0][0]).toMatchObject({ mode: "real", adaptive: true });
    expect(res).toEqual({ success: true, done: false, question: "Q2" });
    expect(store.appendQuestion).toHaveBeenCalledWith(ID, "Q2", "hard");
    expect(store.recordTurnFeedback).not.toHaveBeenCalled();
    expect(store.setTurnBest).not.toHaveBeenCalled();
  });

  it("real + adaptive easier on a low hidden score, same when missing", async () => {
    store.getInterviewSession.mockResolvedValue(doc({ mode: "real", adaptive: true }));
    genTurn.mockResolvedValue({ type: "question", question: "Q2", lastScore: 3 });
    await submitInterviewAnswer(ID, "a");
    expect(store.appendQuestion).toHaveBeenLastCalledWith(ID, "Q2", "easy");
    genTurn.mockResolvedValue({ type: "question", question: "Q3", lastScore: null });
    await submitInterviewAnswer(ID, "a");
    expect(store.appendQuestion).toHaveBeenLastCalledWith(ID, "Q3", "medium");
  });

  it("forces real mode when the flag is off", async () => {
    flags.interview.roundsPractice = false;
    store.getInterviewSession.mockResolvedValue(doc());
    genTurn.mockResolvedValue({ type: "question", question: "Q2" });
    const res = await submitInterviewAnswer(ID, "a");
    expect(res).toEqual({ success: true, done: false, question: "Q2" });
    expect(genTurn.mock.calls[0][0].mode).toBeUndefined();
  });
});

describe("resolved (DB) flag in actions", () => {
  it("practice behaviour follows the DB flag, not the static one", async () => {
    flags.interview.roundsPractice = false;
    mockGetFeatureFlags.mockResolvedValue({ interview: { roundsPractice: true } });
    store.getInterviewSession.mockResolvedValue(doc());
    genTurn.mockResolvedValue({ type: "question", question: "Q2", feedback: fb(9) });
    const res = await submitInterviewAnswer(ID, "a");
    expect(res).toMatchObject({ success: true, feedback: fb(9) });
  });

  it("DB off forces the real-mode shape even when the static flag is on", async () => {
    mockGetFeatureFlags.mockResolvedValue({ interview: { roundsPractice: false } });
    store.getInterviewSession.mockResolvedValue(doc());
    genTurn.mockResolvedValue({ type: "question", question: "Q2" });
    const res = await submitInterviewAnswer(ID, "a");
    expect(res).toEqual({ success: true, done: false, question: "Q2" });
  });

  it("falls back to the static flag when the DB read rejects", async () => {
    flags.interview.roundsPractice = false;
    mockGetFeatureFlags.mockRejectedValue(new Error("db down"));
    store.getInterviewSession.mockResolvedValue(doc());
    genTurn.mockResolvedValue({ type: "question", question: "Q2" });
    const res = await submitInterviewAnswer(ID, "a");
    expect(res).toEqual({ success: true, done: false, question: "Q2" });
  });
});

describe("retryInterviewAnswer", () => {
  const answered = (over: Record<string, unknown> = {}) =>
    doc({ turns: [{ question: "Q1", answer: "A1", bestScore: 6, attempts: 1 }, { question: "Q2" }], ...over });

  it("makes one guarded feedback-only call and keeps the best score when lower", async () => {
    store.getInterviewSession.mockResolvedValue(answered());
    genFb.mockResolvedValue({ feedback: fb(4) });
    const res = await retryInterviewAnswer(ID, "better");
    expect(enforce).toHaveBeenCalledWith("user1", "interview");
    expect(genFb).toHaveBeenCalledTimes(1);
    expect(genFb).toHaveBeenCalledWith("Q1", "better", "technical");
    expect(genTurn).not.toHaveBeenCalled();
    expect(res).toEqual({ success: true, feedback: fb(4), bestScore: 6 });
    expect(store.setTurnBest).not.toHaveBeenCalled();
    expect(store.recordTurnFeedback).toHaveBeenCalledWith(ID, 0, fb(4), 2);
  });

  it("passes the session round to the feedback call", async () => {
    store.getInterviewSession.mockResolvedValue(answered({ round: "behavioral" }));
    genFb.mockResolvedValue({ feedback: fb(5) });
    await retryInterviewAnswer(ID, "x");
    expect(genFb.mock.calls[0][2]).toBe("behavioral");
  });

  it("raises the best score and stores the matching answer when higher", async () => {
    store.getInterviewSession.mockResolvedValue(answered());
    genFb.mockResolvedValue({ feedback: fb(9) });
    const res = await retryInterviewAnswer(ID, "much better");
    expect(res).toEqual({ success: true, feedback: fb(9), bestScore: 9 });
    expect(store.setTurnBest).toHaveBeenCalledWith(ID, 0, 9, "much better");
  });

  it("returns null feedback without changing stored data", async () => {
    store.getInterviewSession.mockResolvedValue(answered());
    genFb.mockResolvedValue({ feedback: null });
    const res = await retryInterviewAnswer(ID, "x");
    expect(res).toEqual({ success: true, feedback: null, bestScore: 6 });
    expect(store.recordTurnFeedback).not.toHaveBeenCalled();
  });

  it("refuses a time-up session before any AI call or write", async () => {
    store.getInterviewSession.mockResolvedValue(answered());
    store.isInterviewTimeUp.mockReturnValue(true);
    const res = await retryInterviewAnswer(ID, "x");
    expect(res).toEqual({ success: false, error: "Time is up" });
    expect(enforce).not.toHaveBeenCalled();
    expect(genFb).not.toHaveBeenCalled();
    expect(store.recordTurnFeedback).not.toHaveBeenCalled();
    expect(store.setTurnBest).not.toHaveBeenCalled();
  });

  it("refuses a completed session with the ended error and no AI call", async () => {
    store.getInterviewSession.mockResolvedValue(answered({ status: "completed" }));
    const res = await retryInterviewAnswer(ID, "x");
    expect(res).toEqual({ success: false, error: "This interview already ended" });
    expect(enforce).not.toHaveBeenCalled();
    expect(genFb).not.toHaveBeenCalled();
  });

  it("rejects real mode and completed sessions without an AI call", async () => {
    store.getInterviewSession.mockResolvedValue(answered({ mode: "real" }));
    expect((await retryInterviewAnswer(ID, "x")).success).toBe(false);
    store.getInterviewSession.mockResolvedValue(answered({ status: "completed" }));
    expect((await retryInterviewAnswer(ID, "x")).success).toBe(false);
    expect(enforce).not.toHaveBeenCalled();
    expect(genFb).not.toHaveBeenCalled();
  });

  it("does not call the generator when the limit is reached", async () => {
    store.getInterviewSession.mockResolvedValue(answered());
    enforce.mockRejectedValue(new (AiLimitError as unknown as new (m: string) => Error)("limit"));
    expect((await retryInterviewAnswer(ID, "x")).success).toBe(false);
    expect(genFb).not.toHaveBeenCalled();
  });
});

describe("getMyInterviewSessions", () => {
  it("defaults round and mode for old sessions", async () => {
    store.listInterviewSessions.mockResolvedValue([doc({ round: undefined, mode: undefined, adaptive: undefined })]);
    const res = await getMyInterviewSessions();
    expect(res[0]).toMatchObject({ round: "technical", mode: "real" });
  });
});
