jest.mock("../actions", () => ({ getCurrentUserId: jest.fn(), getTopics: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { interview: { progressTracking: true } } }));
jest.mock("@/lib/interview/store", () => ({ getCompletedSessionScores: jest.fn() }));
jest.mock("@/lib/interview/answerScoreStore", () => ({
  getAnswerScoresForUser: jest.fn(),
  getAnswerScoresForTopic: jest.fn(),
}));
jest.mock("@/lib/interview/revisionTipGenerator", () => ({ generateRevisionTip: jest.fn() }));

import * as actionsMod from "../actions";
import * as storeMod from "@/lib/interview/store";
import * as scoreMod from "@/lib/interview/answerScoreStore";
import { generateRevisionTip as genFn } from "@/lib/interview/revisionTipGenerator";
import { REVISION_TIP_FAILED } from "@/lib/ai/messages";
import { featureFlags } from "@/lib/featureFlags";
import { getMyInterviewProgress, getMyRevisionTip } from "../interview-progress-actions";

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
const gen = genFn as jest.Mock;
const flags = featureFlags as unknown as { interview: { progressTracking: boolean } };

const answer = (topic: string, score: number) => ({
  topic,
  topicKey: topic.toLowerCase(),
  score,
  question: "Q",
  answer: "A",
  createdAt: new Date("2025-01-02"),
});

beforeEach(() => {
  jest.clearAllMocks();
  flags.interview.progressTracking = true;
  actions.getCurrentUserId.mockResolvedValue("user1");
  actions.getTopics.mockResolvedValue([{ _id: "t1", title: "React" }]);
  store.getCompletedSessionScores.mockResolvedValue([
    { id: "s1", role: "Dev", difficulty: "easy", score: 6, completedAt: new Date("2025-01-01") },
  ]);
  scores.getAnswerScoresForUser.mockResolvedValue([answer("React", 3), answer("SQL", 9)]);
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("getMyInterviewProgress", () => {
  it("returns trend, topics and linked suggestions for the user", async () => {
    const view = await getMyInterviewProgress();
    expect(scores.getAnswerScoresForUser).toHaveBeenCalledWith("user1");
    expect(view.trend).toHaveLength(1);
    expect(view.suggestions).toEqual([
      expect.objectContaining({ topic: "React", matchedTopic: { id: "t1", title: "React" } }),
    ]);
  });

  it("returns an empty view when unauthenticated or flag off", async () => {
    actions.getCurrentUserId.mockResolvedValue(null);
    expect(await getMyInterviewProgress()).toMatchObject({ trend: [], topics: [], suggestions: [], hasAnswerData: false });
    actions.getCurrentUserId.mockResolvedValue("user1");
    flags.interview.progressTracking = false;
    expect((await getMyInterviewProgress()).trend).toEqual([]);
    expect(store.getCompletedSessionScores).not.toHaveBeenCalled();
  });
});

describe("getMyRevisionTip", () => {
  it("fails when unauthenticated or disabled", async () => {
    actions.getCurrentUserId.mockResolvedValue(null);
    expect(await getMyRevisionTip("React")).toEqual({ success: false, error: "Unauthorized" });
    actions.getCurrentUserId.mockResolvedValue("user1");
    flags.interview.progressTracking = false;
    expect(await getMyRevisionTip("React")).toMatchObject({ success: false });
    expect(gen).not.toHaveBeenCalled();
  });

  it("rejects topics not in the user's data", async () => {
    scores.getAnswerScoresForTopic.mockResolvedValue([]);
    const res = await getMyRevisionTip("Nope");
    expect(res.success).toBe(false);
    expect(scores.getAnswerScoresForTopic).toHaveBeenCalledWith("user1", "nope");
    expect(gen).not.toHaveBeenCalled();
  });

  it("generates a tip grounded in weak answers", async () => {
    scores.getAnswerScoresForTopic.mockResolvedValue([answer("React", 3), answer("React", 9)]);
    gen.mockResolvedValue("Revise hooks");
    const res = await getMyRevisionTip("  React ");
    expect(res).toEqual({ success: true, tip: "Revise hooks" });
    expect(gen.mock.calls[0][0].weakAnswers).toHaveLength(1);
  });

  it("returns an error result when the provider fails", async () => {
    scores.getAnswerScoresForTopic.mockResolvedValue([answer("React", 3)]);
    gen.mockRejectedValue(new Error("provider down"));
    expect(await getMyRevisionTip("React")).toEqual({ success: false, error: REVISION_TIP_FAILED });
  });
});
