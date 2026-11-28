jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn() }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    interview: { enabled: true, progressTracking: true },
    jobReady: { cvOnboarding: true, interviewFeedback: true, readinessSummary: true },
    topics: { enabled: true },
  },
}));
jest.mock("@/lib/interview/resumeStore", () => ({ deleteUserResume: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({ scrubSessionResumeCopies: jest.fn() }));
jest.mock("@/lib/interview/answerScoreStore", () => ({ getAnswerScoresForUser: jest.fn() }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({
  deleteUneditedCvTopics: jest.fn(),
  listCvTopics: jest.fn(),
  listCvTopicsForMatching: jest.fn(),
}));
jest.mock("@/lib/jobReady/stateStore", () => ({
  clearDismissedCvKeys: jest.fn(),
  clearGeneration: jest.fn(),
  setDismissed: jest.fn(),
  setFeedbackAppendEnabled: jest.fn(),
}));
jest.mock("@/lib/jobReady/view", () => ({ isJobReadyEnabled: jest.fn(), loadJobReadyView: jest.fn() }));

import * as actionsMod from "../actions";
import * as scoreMod from "@/lib/interview/answerScoreStore";
import * as topicMod from "@/lib/jobReady/cvTopicStore";
import * as stateMod from "@/lib/jobReady/stateStore";
import { featureFlags } from "@/lib/featureFlags";
import { getReadinessSummary, setInterviewFeedbackAppend } from "../job-ready-actions";

const actions = actionsMod as unknown as Record<string, jest.Mock>;
const scores = scoreMod as unknown as Record<string, jest.Mock>;
const topics = topicMod as unknown as Record<string, jest.Mock>;
const state = stateMod as unknown as Record<string, jest.Mock>;
const flags = featureFlags as unknown as {
  interview: { enabled: boolean; progressTracking: boolean };
  jobReady: { cvOnboarding: boolean; interviewFeedback: boolean; readinessSummary: boolean };
  topics: { enabled: boolean };
};

const answer = (topic: string, score: number) => ({
  topic,
  topicKey: topic.toLowerCase(),
  score,
  question: "SECRET-QUESTION",
  answer: "SECRET-ANSWER",
  feedback: "SECRET-FEEDBACK",
  createdAt: new Date("2026-01-02"),
});

beforeEach(() => {
  jest.clearAllMocks();
  flags.interview.enabled = true;
  flags.interview.progressTracking = true;
  flags.jobReady.cvOnboarding = true;
  flags.jobReady.interviewFeedback = true;
  flags.jobReady.readinessSummary = true;
  flags.topics.enabled = true;
  actions.getCurrentUserId.mockResolvedValue("user1");
  topics.listCvTopicsForMatching.mockResolvedValue([
    { id: "t1", title: "React", cvKey: "react" },
    { id: "t2", title: "SQL", cvKey: "sql" },
  ]);
  scores.getAnswerScoresForUser.mockResolvedValue([answer("React", 4)]);
});

describe("getReadinessSummary", () => {
  it("returns the computed view scoped to the signed-in user, without answers or CV text", async () => {
    const view = await getReadinessSummary();
    expect(topics.listCvTopicsForMatching).toHaveBeenCalledWith("user1");
    expect(scores.getAnswerScoresForUser).toHaveBeenCalledWith("user1");
    expect(view).toMatchObject({ enabled: true, totalCvTopics: 2, coveredCount: 1, weakCount: 1, averageScore: 4 });
    expect(view.nextToRevise.map((n) => n.topicId)).toEqual(["t1", "t2"]);
    expect(JSON.stringify(view)).not.toContain("SECRET");
  });

  it("returns a disabled view when signed out, without reading data", async () => {
    actions.getCurrentUserId.mockResolvedValue(null);
    const view = await getReadinessSummary();
    expect(view.enabled).toBe(false);
    expect(topics.listCvTopicsForMatching).not.toHaveBeenCalled();
    expect(scores.getAnswerScoresForUser).not.toHaveBeenCalled();
  });

  it.each([
    ["readinessSummary", () => (flags.jobReady.readinessSummary = false)],
    ["interview.enabled", () => (flags.interview.enabled = false)],
    ["progressTracking", () => (flags.interview.progressTracking = false)],
    ["cvOnboarding", () => (flags.jobReady.cvOnboarding = false)],
    ["topics.enabled", () => (flags.topics.enabled = false)],
  ])("returns a disabled view when %s is off", async (_n, off) => {
    off();
    expect((await getReadinessSummary()).enabled).toBe(false);
    expect(actions.getCurrentUserId).not.toHaveBeenCalled();
    expect(scores.getAnswerScoresForUser).not.toHaveBeenCalled();
  });

  it("throws a generic error when the store fails so the UI can show a retry", async () => {
    scores.getAnswerScoresForUser.mockRejectedValue(new Error("db down with SECRET"));
    await expect(getReadinessSummary()).rejects.toThrow("Failed to load your readiness summary");
  });
});

describe("setInterviewFeedbackAppend", () => {
  it("requires a session", async () => {
    actions.getCurrentUserId.mockResolvedValue(null);
    expect(await setInterviewFeedbackAppend(false)).toEqual({ success: false, error: "Unauthorized" });
    expect(state.setFeedbackAppendEnabled).not.toHaveBeenCalled();
  });

  it("persists the choice for the user", async () => {
    expect(await setInterviewFeedbackAppend(false)).toEqual({ success: true });
    expect(state.setFeedbackAppendEnabled).toHaveBeenCalledWith("user1", false);
    await setInterviewFeedbackAppend(true);
    expect(state.setFeedbackAppendEnabled).toHaveBeenLastCalledWith("user1", true);
  });

  it("is disabled when the flag is off and reports store failures", async () => {
    flags.jobReady.interviewFeedback = false;
    expect(await setInterviewFeedbackAppend(true)).toEqual({ success: false, error: "Disabled" });
    flags.jobReady.interviewFeedback = true;
    state.setFeedbackAppendEnabled.mockRejectedValue(new Error("db"));
    expect((await setInterviewFeedbackAppend(true)).success).toBe(false);
  });
});
