/** @jest-environment node */
import { fakeSessions } from "@/lib/interview/__testutils__/fakeSessions";

const mockDb = fakeSessions();
jest.mock("../actions", () => ({
  getCurrentUserId: jest.fn(),
  getTopics: jest.fn(),
  isCurrentUserAdmin: jest.fn(),
}));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: { interview: { enabled: true, progressTracking: true, learningPlan: true } },
}));
jest.mock("@/lib/ai/budget", () => ({
  ...jest.requireActual("@/lib/ai/budget"),
  getConfirmedProviders: jest.fn(async () => ({ ok: true, providers: ["gemini"] })),
}));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn(), generateFinalReport: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({
  ...jest.requireActual("@/lib/interview/store"),
  getCompletedInterviewFeedbacks: jest.fn(),
  getCompletedSessionScores: jest.fn(),
  countCompletedSessions: jest.fn(),
}));
jest.mock("@/lib/interview/insightsGenerator", () => ({ generateLearningInsights: jest.fn() }));
jest.mock("@/lib/interview/revisionTipGenerator", () => ({ generateRevisionTip: jest.fn() }));
jest.mock("@/lib/interview/insightsStore", () => ({
  getUserInsights: jest.fn(),
  saveUserInsights: jest.fn(),
  setInsightItemDone: jest.fn(),
}));
jest.mock("@/lib/interview/answerScoreStore", () => ({
  getAnswerScoresForUser: jest.fn().mockResolvedValue([]),
  getAnswerScoresForTopic: jest.fn(),
  getAnswerScoresForSession: async () => [],
  saveAnswerScores: jest.fn(),
}));
jest.mock("@/lib/jobReady/feedbackStore", () => ({ appendInterviewFeedback: jest.fn() }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/aiLimits/guard", () => {
  const actual = jest.requireActual("@/lib/aiLimits/guard");
  return { ...actual, enforceAiUse: jest.fn() };
});

import * as actionsMod from "../actions";
import * as storeMod from "@/lib/interview/store";
import * as scoreMod from "@/lib/interview/answerScoreStore";
import { generateFinalReport, generateInterviewTurn } from "@/lib/interview/generator";
import { generateLearningInsights } from "@/lib/interview/insightsGenerator";
import { generateRevisionTip } from "@/lib/interview/revisionTipGenerator";
import { AiLimitError, aiLimitMessage, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError, getConfirmedProviders } from "@/lib/ai/budget";
import { questionBudget, questionLimit, scoringBudget } from "@/lib/interview/messages";
import { endInterviewEarly, generateMyLearningInsights, submitInterviewAnswer } from "../interview-actions";
import { generateMyLearningPlan } from "../interview-learning-plan-actions";
import { getMyRevisionTip } from "../interview-progress-actions";

const actions = actionsMod as unknown as Record<string, jest.Mock>;
const store = storeMod as unknown as Record<string, jest.Mock>;
const scores = scoreMod as unknown as Record<string, jest.Mock>;
const enforce = enforceAiUse as jest.Mock;

const blocked = {
  success: false,
  error: aiLimitMessage("interview"),
  code: "AI_LIMIT_REACHED",
};
const USER = "507f1f77bcf86cd799439011";
const feedback = { summary: "ok", strengths: [], improvements: [], score: 7 };

beforeEach(() => {
  jest.clearAllMocks();
  actions.getCurrentUserId.mockResolvedValue(USER);
  enforce.mockRejectedValue(new AiLimitError("interview", 60, new Date()));
  mockDb.reset();
  (generateFinalReport as jest.Mock).mockResolvedValue({ ok: true, report: feedback });
  store.getCompletedInterviewFeedbacks.mockResolvedValue([{ id: "s1" }]);
  store.getCompletedSessionScores.mockResolvedValue([]);
  scores.getAnswerScoresForTopic.mockResolvedValue([{ topic: "React", score: 2, question: "q", answer: "a" }]);
});

describe("interview AI limit", () => {
  it("submitInterviewAnswer now saves the answer first and is then refused before the LLM", async () => {
    const id = mockDb.add(USER);
    await expect(submitInterviewAnswer(id, "my answer")).resolves.toEqual({
      success: false,
      error: questionLimit(),
      code: "AI_LIMIT_REACHED",
      stage: "question",
      answerSaved: true,
      answeredCount: 1,
    });
    expect(enforce).toHaveBeenCalledWith(USER, "interview");
    expect(mockDb.read(id).turns).toEqual([{ question: "Q1", answer: "my answer" }]);
    expect(generateInterviewTurn).not.toHaveBeenCalled();
  });

  it("endInterviewEarly is no longer refused: final scoring is outside the daily limit", async () => {
    const id = mockDb.add(USER, { turns: [{ question: "Q", answer: "A" }] });
    await expect(endInterviewEarly(id)).resolves.toEqual({
      success: true,
      feedback,
      detail: expect.objectContaining({ id, feedback }),
    });
    expect(enforce).not.toHaveBeenCalled();
  });

  it("generateMyLearningInsights is refused before the LLM", async () => {
    await expect(generateMyLearningInsights()).resolves.toEqual(blocked);
    expect(generateLearningInsights).not.toHaveBeenCalled();
  });

  it("generateMyLearningPlan is refused before the LLM", async () => {
    await expect(generateMyLearningPlan()).resolves.toEqual(blocked);
    expect(generateLearningInsights).not.toHaveBeenCalled();
  });

  it("getMyRevisionTip is refused before the LLM", async () => {
    await expect(getMyRevisionTip("React")).resolves.toEqual(blocked);
    expect(generateRevisionTip).not.toHaveBeenCalled();
  });

  it("proceeds to the LLM when the limit allows", async () => {
    enforce.mockResolvedValue({ limit: 60, used: 1, remaining: 59 });
    (generateRevisionTip as jest.Mock).mockResolvedValue("a tip");
    await expect(getMyRevisionTip("React")).resolves.toEqual({ success: true, tip: "a tip" });
  });
});

describe("interview AI budget", () => {
  const budgetBlocked = {
    success: false,
    error: "AI features are paused for the rest of the month. Please try again after 1 January.",
    code: "AI_BUDGET_REACHED",
  };
  beforeEach(() => {
    enforce.mockRejectedValue(new AiBudgetError(new Date("2026-12-04T10:00:00Z")));
  });

  it("submitInterviewAnswer now saves the answer first and then returns the budget result", async () => {
    const id = mockDb.add(USER);
    await expect(submitInterviewAnswer(id, "my answer")).resolves.toEqual({
      success: false,
      error: questionBudget(1, new Date(Date.UTC(2027, 0, 1))),
      code: "AI_BUDGET_REACHED",
      stage: "question",
      answerSaved: true,
      answeredCount: 1,
    });
    expect(mockDb.read(id).turns[0].answer).toBe("my answer");
    expect(generateInterviewTurn).not.toHaveBeenCalled();
  });

  it("endInterviewEarly returns the budget result with the saved answers in its text", async () => {
    jest.useFakeTimers({ now: new Date("2026-12-04T10:00:00Z") });
    (getConfirmedProviders as jest.Mock).mockResolvedValueOnce({ ok: false, reason: "over-cap" });
    const id = mockDb.add(USER, { turns: [{ question: "Q", answer: "A" }] });
    await expect(endInterviewEarly(id)).resolves.toMatchObject({
      success: false,
      error: scoringBudget(1, new Date(Date.UTC(2027, 0, 1))),
      code: "AI_BUDGET_REACHED",
    });
    jest.useRealTimers();
    expect(generateFinalReport).not.toHaveBeenCalled();
    expect(mockDb.read(id).status).toBe("in_progress");
  });

  it("generateMyLearningInsights, generateMyLearningPlan and getMyRevisionTip return the budget result", async () => {
    await expect(generateMyLearningInsights()).resolves.toEqual(budgetBlocked);
    await expect(generateMyLearningPlan()).resolves.toEqual(budgetBlocked);
    await expect(getMyRevisionTip("React")).resolves.toEqual(budgetBlocked);
    expect(generateLearningInsights).not.toHaveBeenCalled();
    expect(generateRevisionTip).not.toHaveBeenCalled();
  });

  it("returns the budget result when a generator throws AiBudgetError mid-request", async () => {
    enforce.mockResolvedValue({ limit: 60, used: 1, remaining: 59 });
    (generateRevisionTip as jest.Mock).mockRejectedValue(new AiBudgetError(new Date("2026-12-04T10:00:00Z")));
    await expect(getMyRevisionTip("React")).resolves.toEqual(budgetBlocked);
  });
});
