jest.mock("../actions", () => ({ getCurrentUserId: jest.fn(), getTopics: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: { interview: { learningPlan: true, progressTracking: true } },
}));
jest.mock("@/lib/interview/store", () => ({
  getCompletedInterviewFeedbacks: jest.fn(),
  getCompletedSessionScores: jest.fn(),
  countCompletedSessions: jest.fn(),
}));
jest.mock("@/lib/interview/answerScoreStore", () => ({ getAnswerScoresForUser: jest.fn() }));
jest.mock("@/lib/interview/insightsGenerator", () => ({ generateLearningInsights: jest.fn() }));
jest.mock("@/lib/interview/insightsStore", () => ({
  getUserInsights: jest.fn(),
  saveUserInsights: jest.fn(),
  setInsightItemDone: jest.fn(),
}));

import * as actionsMod from "../actions";
import * as storeMod from "@/lib/interview/store";
import * as scoreMod from "@/lib/interview/answerScoreStore";
import * as genMod from "@/lib/interview/insightsGenerator";
import * as insightsMod from "@/lib/interview/insightsStore";
import { LEARNING_PLAN_FAILED } from "@/lib/ai/messages";
import { featureFlags } from "@/lib/featureFlags";
import { getMyLearningPlan, generateMyLearningPlan, setLearningPlanItemDone } from "../interview-learning-plan-actions";

// The daily AI limit is covered in lib/aiLimits and the *-limit tests; here it never blocks.
jest.mock("@/lib/aiLimits/guard", () => ({
  enforceAiUse: jest.fn().mockResolvedValue({ exempt: true }),
  AiLimitError: class AiLimitError extends Error {},
  aiLimitResponse: jest.fn(),
  aiLimitActionResult: jest.fn(),
}));


const actions = actionsMod as unknown as Record<string, jest.Mock>;
const store = storeMod as unknown as Record<string, jest.Mock>;
const scores = scoreMod as unknown as Record<string, jest.Mock>;
const gen = genMod as unknown as Record<string, jest.Mock>;
const insights = insightsMod as unknown as Record<string, jest.Mock>;
const flags = featureFlags as unknown as { interview: { learningPlan: boolean; progressTracking: boolean } };

const answer = (topic: string, score: number) => ({
  topic,
  topicKey: topic.toLowerCase(),
  score,
  question: "Q",
  answer: "A",
  createdAt: new Date("2025-01-02"),
});

beforeEach(() => {
  jest.resetAllMocks();
  flags.interview.learningPlan = true;
  flags.interview.progressTracking = true;
  actions.getCurrentUserId.mockResolvedValue("user1");
  actions.getTopics.mockResolvedValue([{ _id: "t1", title: "Docker" }]);
  store.countCompletedSessions.mockResolvedValue(3);
  store.getCompletedInterviewFeedbacks.mockResolvedValue([
    { role: "Dev", skills: [], difficulty: "easy", feedback: { score: 5 }, completedAt: new Date() },
    { role: "Dev", skills: [], difficulty: "easy", feedback: { score: 5 }, completedAt: new Date() },
  ]);
  store.getCompletedSessionScores.mockResolvedValue([]);
  scores.getAnswerScoresForUser.mockResolvedValue([answer("Docker", 2), answer("SQL", 9)]);
  insights.getUserInsights.mockResolvedValue(null);
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("getMyLearningPlan", () => {
  it("returns empty and touches no data when signed out", async () => {
    actions.getCurrentUserId.mockResolvedValue(null);
    expect(await getMyLearningPlan()).toEqual({ plan: null, completedSessionCount: 0, stale: false });
    expect(insights.getUserInsights).not.toHaveBeenCalled();
    expect(store.countCompletedSessions).not.toHaveBeenCalled();
  });

  it("returns empty when the flag is off", async () => {
    flags.interview.learningPlan = false;
    expect((await getMyLearningPlan()).plan).toBeNull();
    expect(actions.getCurrentUserId).not.toHaveBeenCalled();
  });

  it("returns no plan with the session count when none is saved", async () => {
    expect(await getMyLearningPlan()).toEqual({ plan: null, completedSessionCount: 3, stale: false });
    expect(insights.getUserInsights).toHaveBeenCalledWith("user1");
    expect(store.countCompletedSessions).toHaveBeenCalledWith("user1");
  });

  it("normalizes legacy items, links topics and flags staleness", async () => {
    insights.getUserInsights.mockResolvedValue({
      overallSummary: "sum",
      basedOnSessionCount: 2,
      generatedAt: new Date("2025-01-01"),
      topics: [
        { topic: "Docker", reason: "r", priority: "high", averageScore: 3, answerCount: 2 },
        { topic: "Teamwork", reason: "r", priority: "low" },
      ],
    });
    const res = await getMyLearningPlan();
    expect(res.stale).toBe(true);
    expect(res.plan?.topics[0]).toMatchObject({
      topicKey: "docker",
      done: false,
      steps: [],
      matchedTopic: { id: "t1", title: "Docker" },
    });
    expect(res.plan?.topics[1].matchedTopic).toBeUndefined();
  });
});

describe("generateMyLearningPlan", () => {
  it("refuses when signed out or flag off", async () => {
    actions.getCurrentUserId.mockResolvedValue(null);
    expect(await generateMyLearningPlan()).toEqual({ success: false, error: "Unauthorized" });
    flags.interview.learningPlan = false;
    expect((await generateMyLearningPlan()).success).toBe(false);
    expect(gen.generateLearningInsights).not.toHaveBeenCalled();
  });

  it("errors when there are no completed interviews", async () => {
    store.getCompletedInterviewFeedbacks.mockResolvedValue([]);
    const res = await generateMyLearningPlan();
    expect(res.success).toBe(false);
    expect(insights.saveUserInsights).not.toHaveBeenCalled();
  });

  it("passes weak topics, merges done state and saves", async () => {
    gen.generateLearningInsights.mockResolvedValue({
      overallSummary: "new",
      topics: [
        { topic: "Docker", reason: "r", priority: "high", topicKey: "docker", steps: ["a"], averageScore: 2, answerCount: 1 },
      ],
    });
    insights.getUserInsights.mockResolvedValue({
      topics: [{ topic: "Docker", reason: "", priority: "high", topicKey: "docker", done: true }],
    });
    const res = await generateMyLearningPlan();
    const weakArg = gen.generateLearningInsights.mock.calls[0][1];
    expect(weakArg).toHaveLength(1);
    expect(weakArg[0]).toMatchObject({ topic: "Docker", averageScore: 2 });
    expect(insights.saveUserInsights).toHaveBeenCalledWith(
      "user1",
      expect.objectContaining({
        basedOnSessionCount: 2,
        topics: [expect.objectContaining({ topicKey: "docker", done: true })],
      })
    );
    expect(res.success && res.plan.topics[0]).toMatchObject({ done: true, matchedTopic: { id: "t1", title: "Docker" } });
  });

  it("skips weak topics when progress tracking is off", async () => {
    flags.interview.progressTracking = false;
    gen.generateLearningInsights.mockResolvedValue({ overallSummary: "s", topics: [] });
    await generateMyLearningPlan();
    expect(gen.generateLearningInsights.mock.calls[0][1]).toEqual([]);
    expect(scores.getAnswerScoresForUser).not.toHaveBeenCalled();
  });

  it("returns an error and saves nothing when the generator fails", async () => {
    gen.generateLearningInsights.mockRejectedValue(new Error("boom"));
    expect(await generateMyLearningPlan()).toEqual({ success: false, error: LEARNING_PLAN_FAILED });
    expect(insights.saveUserInsights).not.toHaveBeenCalled();
  });
});

describe("setLearningPlanItemDone", () => {
  it("updates only the caller's document", async () => {
    insights.setInsightItemDone.mockResolvedValue(true);
    expect(await setLearningPlanItemDone("Docker", true)).toEqual({ success: true });
    expect(insights.setInsightItemDone).toHaveBeenCalledWith("user1", "docker", true);
  });

  it("refuses when signed out or flag off", async () => {
    actions.getCurrentUserId.mockResolvedValue(null);
    expect((await setLearningPlanItemDone("x", true)).success).toBe(false);
    flags.interview.learningPlan = false;
    expect((await setLearningPlanItemDone("x", true)).success).toBe(false);
    expect(insights.setInsightItemDone).not.toHaveBeenCalled();
  });

  it("reports an unknown item", async () => {
    insights.setInsightItemDone.mockResolvedValue(false);
    expect((await setLearningPlanItemDone("nope", true)).success).toBe(false);
  });
});
