const mockLogError = jest.fn();
const mockLogInfo = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: (...a: unknown[]) => mockLogInfo(...a), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn() }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: { jobReady: { cvOnboarding: true }, topics: { enabled: true } },
}));
jest.mock("@/lib/interview/resumeStore", () => ({ deleteUserResume: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({ scrubSessionResumeCopies: jest.fn() }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({
  countUneditedCvCleanup: jest.fn(),
  deleteUneditedCvTopics: jest.fn(),
  listCvTopics: jest.fn(),
  listCvTopicsForMatching: jest.fn(),
}));
jest.mock("@/lib/interview/answerScoreStore", () => ({ getAnswerScoresForUser: jest.fn() }));
jest.mock("@/lib/jobReady/stateStore", () => ({
  clearDismissedCvKeys: jest.fn(),
  clearGeneration: jest.fn(),
  setDismissed: jest.fn(),
  setFeedbackAppendEnabled: jest.fn(),
}));
jest.mock("@/lib/jobReady/view", () => ({
  isJobReadyEnabled: jest.fn(),
  loadJobReadyView: jest.fn(),
}));

import * as actionsMod from "../actions";
import * as resumeMod from "@/lib/interview/resumeStore";
import * as sessionMod from "@/lib/interview/store";
import * as topicMod from "@/lib/jobReady/cvTopicStore";
import * as stateMod from "@/lib/jobReady/stateStore";
import * as viewMod from "@/lib/jobReady/view";
import { featureFlags } from "@/lib/featureFlags";
import {
  deleteMyCv,
  dismissCvPrompt,
  getCvCleanupCounts,
  getJobReadyState,
  restoreCvPrompt,
  restoreSkippedCvTopics,
} from "../job-ready-actions";

const m = <T,>(mod: unknown) => mod as T & Record<string, jest.Mock>;
const actions = m<object>(actionsMod);
const resume = m<object>(resumeMod);
const sessions = m<object>(sessionMod);
const topics = m<object>(topicMod);
const state = m<object>(stateMod);
const view = m<object>(viewMod);
const flags = featureFlags as unknown as { jobReady: { cvOnboarding: boolean } };

const UID = "user1";

beforeEach(() => {
  jest.clearAllMocks();
  flags.jobReady.cvOnboarding = true;
  actions.getCurrentUserId.mockResolvedValue(UID);
  view.isJobReadyEnabled.mockReturnValue(true);
  view.loadJobReadyView.mockResolvedValue({ enabled: true, hasCv: true });
  resume.deleteUserResume.mockResolvedValue(true);
  topics.deleteUneditedCvTopics.mockResolvedValue({ removed: 2, kept: 1, subjectRemoved: false });
  topics.listCvTopics.mockResolvedValue([{}, {}, {}]);
  sessions.scrubSessionResumeCopies.mockResolvedValue(4);
  state.clearDismissedCvKeys.mockResolvedValue(2);
});

describe("auth and flag", () => {
  it("returns Unauthorized and touches no data without a session", async () => {
    actions.getCurrentUserId.mockResolvedValue(null);
    expect(await dismissCvPrompt()).toEqual({ success: false, error: "Unauthorized" });
    expect(await restoreCvPrompt()).toEqual({ success: false, error: "Unauthorized" });
    expect(await deleteMyCv({ deleteTopics: true, scrubPastInterviews: true })).toMatchObject({ success: false, error: "Unauthorized" });
    expect(await restoreSkippedCvTopics()).toMatchObject({ success: false, error: "Unauthorized" });
    expect((await getJobReadyState()).enabled).toBe(false);
    expect(state.setDismissed).not.toHaveBeenCalled();
    expect(resume.deleteUserResume).not.toHaveBeenCalled();
    expect(sessions.scrubSessionResumeCopies).not.toHaveBeenCalled();
    expect(state.clearDismissedCvKeys).not.toHaveBeenCalled();
    expect(view.loadJobReadyView).not.toHaveBeenCalled();
  });

  it("returns disabled with the flag off", async () => {
    flags.jobReady.cvOnboarding = false;
    view.isJobReadyEnabled.mockReturnValue(false);
    expect(await dismissCvPrompt()).toEqual({ success: false, error: "Disabled" });
    expect(await deleteMyCv({ scrubPastInterviews: true })).toMatchObject({ success: false, error: "Disabled" });
    expect(await restoreSkippedCvTopics()).toMatchObject({ success: false, error: "Disabled" });
    expect((await getJobReadyState()).enabled).toBe(false);
    expect(resume.deleteUserResume).not.toHaveBeenCalled();
    expect(sessions.scrubSessionResumeCopies).not.toHaveBeenCalled();
  });
});

describe("getJobReadyState", () => {
  it("loads the view for the session user", async () => {
    expect(await getJobReadyState()).toEqual({ enabled: true, hasCv: true });
    expect(view.loadJobReadyView).toHaveBeenCalledWith(UID);
  });
});

describe("dismiss and restore prompt", () => {
  it("writes dismissal for the session user only", async () => {
    expect(await dismissCvPrompt()).toEqual({ success: true });
    expect(state.setDismissed).toHaveBeenCalledWith(UID, true);
    expect(await restoreCvPrompt()).toEqual({ success: true });
    expect(state.setDismissed).toHaveBeenLastCalledWith(UID, false);
  });
});

describe("deleteMyCv", () => {
  it("keeps topics by default but clears resume, generation and tombstones", async () => {
    const res = await deleteMyCv({ deleteTopics: false });
    expect(res).toEqual({ success: true, removedTopics: 0, keptTopics: 3, scrubbedSessions: 0 });
    expect(resume.deleteUserResume).toHaveBeenCalledWith(UID);
    expect(state.clearGeneration).toHaveBeenCalledWith(UID);
    expect(state.clearDismissedCvKeys).toHaveBeenCalledWith(UID);
    expect(topics.deleteUneditedCvTopics).not.toHaveBeenCalled();
  });

  it("deleting unedited topics adds no tombstones and clears existing ones", async () => {
    const res = await deleteMyCv({ deleteTopics: true });
    expect(res).toMatchObject({ success: true, removedTopics: 2, keptTopics: 1 });
    expect(topics.deleteUneditedCvTopics).toHaveBeenCalledWith(UID);
    expect(state.clearDismissedCvKeys).toHaveBeenCalledWith(UID);
    expect(Object.keys(state)).not.toContain("addDismissedCvKey");
  });

  it("scrubs past interviews only when asked, for the session user", async () => {
    await deleteMyCv({});
    await deleteMyCv({ scrubPastInterviews: false });
    await deleteMyCv();
    expect(sessions.scrubSessionResumeCopies).not.toHaveBeenCalled();
    const res = await deleteMyCv({ scrubPastInterviews: true });
    expect(res.scrubbedSessions).toBe(4);
    expect(sessions.scrubSessionResumeCopies).toHaveBeenCalledTimes(1);
    expect(sessions.scrubSessionResumeCopies).toHaveBeenCalledWith(UID);
  });

  it("logs counts and ids only on success", async () => {
    await deleteMyCv({ deleteTopics: true, scrubPastInterviews: true });
    expect(mockLogInfo).toHaveBeenCalledTimes(1);
    const ctx = mockLogInfo.mock.calls[0][2];
    expect(ctx).toEqual({ userId: UID, removedTopics: 2, keptTopics: 1, scrubbedSessions: 4, scrubPastInterviews: true });
    for (const v of Object.values(ctx)) expect(["string", "number", "boolean"]).toContain(typeof v);
  });

  it("logs only the user id on failure and reports an error", async () => {
    sessions.scrubSessionResumeCopies.mockRejectedValue(new Error("mongo down"));
    const res = await deleteMyCv({ scrubPastInterviews: true });
    expect(res).toMatchObject({ success: false });
    expect(mockLogError).toHaveBeenCalledTimes(1);
    expect(mockLogError.mock.calls[0][2]).toEqual({ userId: UID });
  });
});

describe("getCvCleanupCounts", () => {
  it("returns only the numbers for the session user and writes nothing", async () => {
    topics.countUneditedCvCleanup.mockResolvedValue({ topics: 2, kept: 5, subtopics: 3, notes: 1 });
    expect(await getCvCleanupCounts()).toEqual({ success: true, topics: 2, kept: 5, subtopics: 3, notes: 1 });
    expect(topics.countUneditedCvCleanup).toHaveBeenCalledWith(UID);
    expect(topics.deleteUneditedCvTopics).not.toHaveBeenCalled();
    expect(resume.deleteUserResume).not.toHaveBeenCalled();
    expect(state.clearDismissedCvKeys).not.toHaveBeenCalled();
  });

  it("reads nothing without a session or with the flag off", async () => {
    actions.getCurrentUserId.mockResolvedValue(null);
    expect(await getCvCleanupCounts()).toEqual({ success: false, error: "Unauthorized" });
    flags.jobReady.cvOnboarding = false;
    expect(await getCvCleanupCounts()).toEqual({ success: false, error: "Disabled" });
    expect(topics.countUneditedCvCleanup).not.toHaveBeenCalled();
  });

  it("logs a failure with the user id only", async () => {
    topics.countUneditedCvCleanup.mockRejectedValue(new Error("mongo down"));
    expect(await getCvCleanupCounts()).toMatchObject({ success: false });
    expect(mockLogError.mock.calls[0][2]).toEqual({ userId: UID });
  });
});

describe("restoreSkippedCvTopics", () => {
  it("clears the session user's tombstones", async () => {
    expect(await restoreSkippedCvTopics()).toEqual({ success: true, cleared: 2 });
    expect(state.clearDismissedCvKeys).toHaveBeenCalledWith(UID);
  });
});
