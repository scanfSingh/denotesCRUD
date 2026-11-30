const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("../actions", () => ({
  getCurrentUserId: jest.fn(),
  getTopics: jest.fn(),
  isCurrentUserAdmin: jest.fn(),
}));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/jobReady/feedbackStore", () => ({ appendInterviewFeedback: jest.fn() }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: { interview: { progressTracking: true, learningPlan: true } },
  listToggleableFlags: jest.fn(),
  getFlagAtPath: jest.fn(),
}));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({
  getInterviewSession: jest.fn(),
  appendQuestion: jest.fn(),
  answerLastTurn: jest.fn(),
  completeInterviewSession: jest.fn(),
  completeInterviewWithoutFeedback: jest.fn(),
  listInterviewSessions: jest.fn(),
  isInterviewTimeUp: jest.fn(),
  getCompletedInterviewFeedbacks: jest.fn(),
  getCompletedSessionScores: jest.fn(),
  countCompletedSessions: jest.fn(),
}));
jest.mock("@/lib/interview/answerScoreStore", () => ({
  saveAnswerScores: jest.fn(),
  getAnswerScoresForUser: jest.fn(),
  getAnswerScoresForTopic: jest.fn(),
}));
jest.mock("@/lib/interview/insightsGenerator", () => ({ generateLearningInsights: jest.fn() }));
jest.mock("@/lib/interview/insightsStore", () => ({
  getUserInsights: jest.fn(),
  saveUserInsights: jest.fn(),
  setInsightItemDone: jest.fn(),
}));
jest.mock("@/lib/interview/revisionTipGenerator", () => ({ generateRevisionTip: jest.fn() }));
jest.mock("@/lib/rag/ingest", () => ({ ingestUrls: jest.fn(), ingestUserContent: jest.fn() }));
jest.mock("@/lib/rag/vectorStore", () => ({
  resetVectorStore: jest.fn(),
  vectorStoreStats: jest.fn(),
  userNamespace: jest.fn(),
}));
jest.mock("@/lib/rag/config", () => ({ ragConfig: { upstash: {}, gemini: {}, groq: {} } }));
jest.mock("@/lib/featureFlagOverrides", () => ({
  getFeatureFlags: jest.fn(),
  setFeatureFlagValue: jest.fn(),
  resetFeatureFlagValue: jest.fn(),
}));

import * as actionsMod from "../actions";
import * as storeMod from "@/lib/interview/store";
import * as ragIngest from "@/lib/rag/ingest";
import * as overrides from "@/lib/featureFlagOverrides";
import * as insightsMod from "@/lib/interview/insightsStore";
import { submitInterviewAnswer } from "../interview-actions";
import { syncMyNotesToRag } from "../rag-actions";
import { setFeatureFlagOverride } from "../feature-flags-actions";
import { getMyInterviewProgress } from "../interview-progress-actions";
import { getMyLearningPlan } from "../interview-learning-plan-actions";

const actions = actionsMod as unknown as Record<string, jest.Mock>;
const store = storeMod as unknown as Record<string, jest.Mock>;
const ingest = ragIngest as unknown as Record<string, jest.Mock>;
const ovr = overrides as unknown as Record<string, jest.Mock>;
const insights = insightsMod as unknown as Record<string, jest.Mock>;

const SENTINEL = "SECRET-NOTE-123";

beforeEach(() => {
  jest.clearAllMocks();
  actions.getCurrentUserId.mockResolvedValue("user1");
  actions.isCurrentUserAdmin.mockResolvedValue(true);
});

function expectNoLeak() {
  expect(JSON.stringify(mockLogError.mock.calls.map((c) => [c[0], c[2]]))).not.toContain(SENTINEL);
}

describe("server action error logging", () => {
  it("interview-actions: logs scope + userId, returns the same failure", async () => {
    store.getInterviewSession.mockRejectedValue(new Error("mongo down"));
    const res = await submitInterviewAnswer("507f1f77bcf86cd799439011", SENTINEL);
    expect(res).toEqual({ success: false, error: "mongo down" });
    expect(mockLogError).toHaveBeenCalledTimes(1);
    expect(mockLogError.mock.calls[0][0]).toBe("action/submitInterviewAnswer");
    expect(mockLogError.mock.calls[0][2]).toEqual({ userId: "user1" });
    expectNoLeak();
  });

  it("rag-actions: logs scope + userId, returns the same failure", async () => {
    ingest.ingestUserContent.mockRejectedValue(new Error("upstash down"));
    const res = await syncMyNotesToRag();
    expect(res).toEqual({ success: false, error: "upstash down" });
    expect(mockLogError.mock.calls[0][0]).toBe("action/syncMyNotesToRag");
    expect(mockLogError.mock.calls[0][2]).toEqual({ userId: "user1" });
    expectNoLeak();
  });

  it("feature-flags-actions: logs scope, returns the same failure", async () => {
    ovr.setFeatureFlagValue.mockRejectedValue(new Error("mongo down"));
    const res = await setFeatureFlagOverride("a.b", true);
    expect(res).toEqual({ success: false, error: "Failed to update flag" });
    expect(mockLogError.mock.calls[0][0]).toBe("action/setFeatureFlagOverride");
    expectNoLeak();
  });

  it("interview-progress-actions: logs scope + userId, returns the empty view", async () => {
    store.getCompletedSessionScores.mockRejectedValue(new Error("mongo down"));
    const res = await getMyInterviewProgress();
    expect(res).toMatchObject({ trend: [], topics: [], suggestions: [], hasAnswerData: false });
    expect(mockLogError.mock.calls[0][0]).toBe("action/getMyInterviewProgress");
    expect(mockLogError.mock.calls[0][2]).toEqual({ userId: "user1" });
  });

  it("interview-learning-plan-actions: logs scope + userId, returns the empty plan", async () => {
    insights.getUserInsights.mockRejectedValue(new Error("mongo down"));
    store.countCompletedSessions.mockResolvedValue(1);
    const res = await getMyLearningPlan();
    expect(res.plan).toBeNull();
    expect(mockLogError.mock.calls[0][0]).toBe("action/getMyLearningPlan");
    expect(mockLogError.mock.calls[0][2]).toEqual({ userId: "user1" });
  });
});
