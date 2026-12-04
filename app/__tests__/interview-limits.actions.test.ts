/** @jest-environment node */
jest.mock("../actions", () => ({
  getCurrentUserId: jest.fn(),
  getTopics: jest.fn(),
  isCurrentUserAdmin: jest.fn(),
}));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: { interview: { enabled: true, progressTracking: true, learningPlan: true } },
}));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn() }));
jest.mock("@/lib/interview/insightsGenerator", () => ({ generateLearningInsights: jest.fn() }));
jest.mock("@/lib/interview/revisionTipGenerator", () => ({ generateRevisionTip: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({
  getInterviewSession: jest.fn(),
  answerLastTurn: jest.fn(),
  appendQuestion: jest.fn(),
  completeInterviewSession: jest.fn(),
  completeInterviewWithoutFeedback: jest.fn(),
  getCompletedInterviewFeedbacks: jest.fn(),
  getCompletedSessionScores: jest.fn(),
  countCompletedSessions: jest.fn(),
}));
jest.mock("@/lib/interview/insightsStore", () => ({
  getUserInsights: jest.fn(),
  saveUserInsights: jest.fn(),
  setInsightItemDone: jest.fn(),
}));
jest.mock("@/lib/interview/answerScoreStore", () => ({
  getAnswerScoresForUser: jest.fn().mockResolvedValue([]),
  getAnswerScoresForTopic: jest.fn(),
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
import { generateInterviewTurn } from "@/lib/interview/generator";
import { generateLearningInsights } from "@/lib/interview/insightsGenerator";
import { generateRevisionTip } from "@/lib/interview/revisionTipGenerator";
import { AiLimitError, aiLimitMessage, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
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
const SESSION_ID = "507f1f77bcf86cd799439099";

beforeEach(() => {
  jest.clearAllMocks();
  actions.getCurrentUserId.mockResolvedValue("user1");
  enforce.mockRejectedValue(new AiLimitError("interview", 60, new Date()));
  store.getInterviewSession.mockResolvedValue({
    status: "in_progress",
    turns: [{ question: "Q", answer: "" }, { question: "Q2" }],
    resumeText: "r",
    skills: [],
    role: "dev",
    difficulty: "easy",
  });
  store.getCompletedInterviewFeedbacks.mockResolvedValue([{ id: "s1" }]);
  store.getCompletedSessionScores.mockResolvedValue([]);
  scores.getAnswerScoresForTopic.mockResolvedValue([{ topic: "React", score: 2, question: "q", answer: "a" }]);
});

describe("interview AI limit", () => {
  it("submitInterviewAnswer is refused before saving or calling the LLM", async () => {
    await expect(submitInterviewAnswer(SESSION_ID, "my answer")).resolves.toEqual(blocked);
    expect(enforce).toHaveBeenCalledWith("user1", "interview");
    expect(store.answerLastTurn).not.toHaveBeenCalled();
    expect(generateInterviewTurn).not.toHaveBeenCalled();
  });

  it("endInterviewEarly is refused before the LLM", async () => {
    store.getInterviewSession.mockResolvedValue({
      status: "in_progress",
      turns: [{ question: "Q", answer: "A" }],
      resumeText: "r",
      skills: [],
      role: "dev",
      difficulty: "easy",
    });
    await expect(endInterviewEarly(SESSION_ID)).resolves.toEqual(blocked);
    expect(generateInterviewTurn).not.toHaveBeenCalled();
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

  it("submitInterviewAnswer returns the budget result before saving or calling the LLM", async () => {
    await expect(submitInterviewAnswer(SESSION_ID, "my answer")).resolves.toEqual(budgetBlocked);
    expect(store.answerLastTurn).not.toHaveBeenCalled();
    expect(generateInterviewTurn).not.toHaveBeenCalled();
  });

  it("endInterviewEarly returns the budget result", async () => {
    store.getInterviewSession.mockResolvedValue({
      status: "in_progress",
      turns: [{ question: "Q", answer: "A" }],
      resumeText: "r",
      skills: [],
      role: "dev",
      difficulty: "easy",
    });
    await expect(endInterviewEarly(SESSION_ID)).resolves.toEqual(budgetBlocked);
    expect(generateInterviewTurn).not.toHaveBeenCalled();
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
