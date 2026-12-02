jest.mock("../actions", () => ({ getCurrentUserId: jest.fn(), getTopics: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    interview: { enabled: true, progressTracking: true },
    jobReady: { cvOnboarding: true, interviewFeedback: true },
    topics: { enabled: true },
  },
}));
jest.mock("@/lib/interview/store", () => ({ getCompletedSessionScores: jest.fn() }));
jest.mock("@/lib/interview/answerScoreStore", () => ({
  getAnswerScoresForUser: jest.fn(),
  getAnswerScoresForTopic: jest.fn(),
}));
jest.mock("@/lib/interview/revisionTipGenerator", () => ({ generateRevisionTip: jest.fn() }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));

import * as actionsMod from "../actions";
import * as storeMod from "@/lib/interview/store";
import * as scoreMod from "@/lib/interview/answerScoreStore";
import * as cvMod from "@/lib/jobReady/cvTopicStore";
import { featureFlags } from "@/lib/featureFlags";
import { getMyInterviewProgress } from "../interview-progress-actions";

// The daily AI limit is covered in lib/aiLimits and the *-limit tests; here it never blocks.
jest.mock("@/lib/aiLimits/guard", () => ({
  enforceAiLimit: jest.fn().mockResolvedValue({ exempt: true }),
  AiLimitError: class AiLimitError extends Error {},
  aiLimitResponse: jest.fn(),
  aiLimitActionResult: jest.fn(),
}));


const actions = actionsMod as unknown as Record<string, jest.Mock>;
const store = storeMod as unknown as Record<string, jest.Mock>;
const scores = scoreMod as unknown as Record<string, jest.Mock>;
const cv = cvMod as unknown as Record<string, jest.Mock>;
const flags = featureFlags as unknown as {
  interview: { progressTracking: boolean };
  jobReady: { interviewFeedback: boolean };
};

const answer = (topic: string, score: number, day = 2) => ({
  topic,
  topicKey: topic.toLowerCase(),
  score,
  question: "Q",
  answer: "A",
  createdAt: new Date(`2026-01-${String(day).padStart(2, "0")}`),
});

beforeEach(() => {
  jest.clearAllMocks();
  flags.interview.progressTracking = true;
  flags.jobReady.interviewFeedback = true;
  actions.getCurrentUserId.mockResolvedValue("user1");
  actions.getTopics.mockResolvedValue([]);
  store.getCompletedSessionScores.mockResolvedValue([]);
  cv.listCvTopicsForMatching.mockResolvedValue([
    { id: "t1", title: "React", cvKey: "react" },
    { id: "t2", title: "SQL", cvKey: "sql" },
  ]);
  scores.getAnswerScoresForUser.mockResolvedValue([answer("React", 3), answer("Docker", 8)]);
});

describe("getMyInterviewProgress with CV topics", () => {
  it("adds per-CV-topic stats (including not practised) and other topics", async () => {
    const view = await getMyInterviewProgress();
    expect(cv.listCvTopicsForMatching).toHaveBeenCalledWith("user1");
    expect(view.cvTopics?.map((t) => [t.title, t.averageScore, t.answerCount, t.weak])).toEqual([
      ["React", 3, 1, true],
      ["SQL", null, 0, false],
    ]);
    expect(view.otherTopics?.map((t) => t.topic)).toEqual(["Docker"]);
    // Existing fields are unchanged.
    expect(view.topics.map((t) => t.topic).sort()).toEqual(["Docker", "React"]);
    expect(view.suggestions.map((s) => s.topic)).toEqual(["React"]);
    expect(view.hasAnswerData).toBe(true);
  });

  it("uses only the 200 most recent answers", async () => {
    const recent = Array.from({ length: 200 }, () => answer("React", 9, 20));
    const old = Array.from({ length: 50 }, () => answer("React", 1, 1));
    scores.getAnswerScoresForUser.mockResolvedValue([...old, ...recent]);
    const view = await getMyInterviewProgress();
    const react = view.cvTopics?.find((t) => t.cvKey === "react");
    expect(react).toMatchObject({ answerCount: 200, averageScore: 9, weak: false });
  });

  it("uses getWeakThreshold: an average equal to the threshold is not weak", async () => {
    scores.getAnswerScoresForUser.mockResolvedValue([answer("React", 6)]);
    const view = await getMyInterviewProgress();
    expect(view.cvTopics?.find((t) => t.cvKey === "react")?.weak).toBe(false);
  });

  it("leaves the view unchanged when the flag is off", async () => {
    flags.jobReady.interviewFeedback = false;
    const view = await getMyInterviewProgress();
    expect(view.cvTopics).toBeUndefined();
    expect(view.otherTopics).toBeUndefined();
    expect(cv.listCvTopicsForMatching).not.toHaveBeenCalled();
  });

  it("returns the empty progress when progressTracking is off", async () => {
    flags.interview.progressTracking = false;
    const view = await getMyInterviewProgress();
    expect(view.cvTopics).toBeUndefined();
    expect(cv.listCvTopicsForMatching).not.toHaveBeenCalled();
  });
});
