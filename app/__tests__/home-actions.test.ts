/** @jest-environment node */
const mockTopics = jest.fn();
const mockSubjects = jest.fn();
const mockTasks = jest.fn();
const mockShared = jest.fn();
const mockProgress = jest.fn();
const mockJobReady = jest.fn();
const mockReadiness = jest.fn();
const mockToday = jest.fn();
const mockPlan = jest.fn();
jest.mock("@/app/actions", () => ({
  getTopics: (...a: unknown[]) => mockTopics(...a),
  getSubjects: (...a: unknown[]) => mockSubjects(...a),
  getTasks: (...a: unknown[]) => mockTasks(...a),
  getSharedTopics: (...a: unknown[]) => mockShared(...a),
}));
jest.mock("@/app/interview-progress-actions", () => ({ getMyInterviewProgress: (...a: unknown[]) => mockProgress(...a) }));
jest.mock("@/app/daily-practice-actions", () => ({ getTodayPractice: (...a: unknown[]) => mockToday(...a) }));
jest.mock("@/app/interview-learning-plan-actions", () => ({ getMyLearningPlan: (...a: unknown[]) => mockPlan(...a) }));
jest.mock("@/app/job-ready-actions", () => ({
  getJobReadyState: (...a: unknown[]) => mockJobReady(...a),
  getReadinessSummary: (...a: unknown[]) => mockReadiness(...a),
}));

import * as homeActions from "@/app/home-actions";
import { getHomeDashboard } from "@/app/home-actions";

const extra = { dailyPractice: true, interviewProgress: true, learningPlan: true };
const noExtra = { dailyPractice: false, interviewProgress: false, learningPlan: false };
const all = { topics: true, tasks: true, shared: true, interview: true, jobReady: true, readiness: true, ...extra };
const none = { topics: false, tasks: false, shared: false, interview: false, jobReady: false, readiness: false, ...noExtra };
const done = { enabled: true, generation: { status: "done" } };

beforeEach(() => {
  jest.resetAllMocks();
  mockTopics.mockResolvedValue([{ _id: "t" }]);
  mockSubjects.mockResolvedValue([{ _id: "s" }]);
  mockTasks.mockResolvedValue([{ _id: "k" }]);
  mockShared.mockResolvedValue([{ _id: "h" }]);
  mockProgress.mockResolvedValue({ trend: [1, 2] });
  mockJobReady.mockResolvedValue(done);
  mockReadiness.mockResolvedValue({ enabled: true });
  mockToday.mockResolvedValue({ question: "q" });
  mockPlan.mockResolvedValue({ plan: null });
});

describe("getHomeDashboard", () => {
  it("returns every section ready", async () => {
    const res = await getHomeDashboard(all);
    expect(res.topics).toEqual({ status: "ready", data: [{ _id: "t" }] });
    expect(res.subjects.status).toBe("ready");
    expect(res.tasks.status).toBe("ready");
    expect(res.shared.status).toBe("ready");
    expect(res.interview).toEqual({ status: "ready", data: [1, 2] });
    expect(res.jobReady).toEqual({ status: "ready", data: done });
    expect(res.readiness).toEqual({ status: "ready", data: { enabled: true } });
  });

  it("starts every loader before any resolves", async () => {
    const gate = new Promise<void>((r) => setTimeout(r, 0));
    for (const m of [mockTopics, mockSubjects, mockTasks, mockShared, mockProgress, mockJobReady]) {
      m.mockImplementation(async () => {
        await gate;
        return m === mockProgress ? { trend: [] } : m === mockJobReady ? done : [];
      });
    }
    const p = getHomeDashboard(all);
    await Promise.resolve();
    for (const m of [mockTopics, mockSubjects, mockTasks, mockShared, mockProgress, mockJobReady]) {
      expect(m).toHaveBeenCalledTimes(1);
    }
    await p;
  });

  it("isolates a failing loader to its own section", async () => {
    mockTasks.mockRejectedValue(new Error("boom"));
    const res = await getHomeDashboard(all);
    expect(res.tasks).toEqual({ status: "error" });
    expect(res.topics.status).toBe("ready");
    expect(res.shared.status).toBe("ready");
  });

  it("does not run loaders for sources that are off", async () => {
    const res = await getHomeDashboard(none);
    expect(res.topics).toEqual({ status: "idle" });
    expect(res.readiness).toEqual({ status: "idle" });
    for (const m of [mockTopics, mockSubjects, mockTasks, mockShared, mockProgress, mockJobReady, mockReadiness]) {
      expect(m).not.toHaveBeenCalled();
    }
  });

  it("computes readiness only when generation is done", async () => {
    mockJobReady.mockResolvedValue({ enabled: true, generation: { status: "running" } });
    const res = await getHomeDashboard(all);
    expect(res.readiness).toEqual({ status: "idle" });
    expect(mockReadiness).not.toHaveBeenCalled();
  });

  it("skips readiness when its flag is off even if generation is done", async () => {
    const res = await getHomeDashboard({ ...all, readiness: false });
    expect(res.readiness).toEqual({ status: "idle" });
    expect(mockReadiness).not.toHaveBeenCalled();
  });

  it("reports readiness errors for readiness only", async () => {
    mockReadiness.mockRejectedValue(new Error("x"));
    const res = await getHomeDashboard(all);
    expect(res.readiness).toEqual({ status: "error" });
    expect(res.jobReady.status).toBe("ready");
  });

  it("passes through the loaders' signed-out empty results", async () => {
    mockTopics.mockResolvedValue([]);
    mockJobReady.mockResolvedValue({ enabled: false, generation: null });
    const res = await getHomeDashboard(all);
    expect(res.topics).toEqual({ status: "ready", data: [] });
    expect(res.readiness).toEqual({ status: "idle" });
  });

  it("fills the new sections and runs the progress read once for trend and widget", async () => {
    const view = { trend: [1, 2], sessions: [] };
    mockProgress.mockResolvedValue(view);
    const res = await getHomeDashboard(all);
    expect(res.dailyPractice).toEqual({ status: "ready", data: { question: "q" } });
    expect(res.interviewProgress).toEqual({ status: "ready", data: view });
    expect(res.learningPlan).toEqual({ status: "ready", data: { plan: null } });
    expect(res.interview).toEqual({ status: "ready", data: view.trend });
    expect(mockProgress).toHaveBeenCalledTimes(1);
  });

  it("runs progress once for the widget alone and not at all when neither wants it", async () => {
    await getHomeDashboard({ ...none, interviewProgress: true });
    expect(mockProgress).toHaveBeenCalledTimes(1);
    mockProgress.mockClear();
    await getHomeDashboard({ ...none, dailyPractice: true });
    expect(mockProgress).not.toHaveBeenCalled();
    expect(mockPlan).not.toHaveBeenCalled();
  });

  it("isolates daily practice and learning plan failures", async () => {
    mockToday.mockRejectedValue(new Error("x"));
    mockPlan.mockRejectedValue(new Error("y"));
    const res = await getHomeDashboard(all);
    expect(res.dailyPractice).toEqual({ status: "error" });
    expect(res.learningPlan).toEqual({ status: "error" });
    expect(res.interviewProgress.status).toBe("ready");
    expect(res.topics.status).toBe("ready");
  });

  it("a rejected shared progress read errors only its two sections", async () => {
    mockProgress.mockRejectedValue(new Error("p"));
    const res = await getHomeDashboard(all);
    expect(res.interview).toEqual({ status: "error" });
    expect(res.interviewProgress).toEqual({ status: "error" });
    expect(res.dailyPractice.status).toBe("ready");
    expect(res.learningPlan.status).toBe("ready");
  });

  it("keeps the new loaders idle when their request flags are off", async () => {
    const res = await getHomeDashboard(none);
    expect(res.dailyPractice).toEqual({ status: "idle" });
    expect(res.interviewProgress).toEqual({ status: "idle" });
    expect(res.learningPlan).toEqual({ status: "idle" });
    expect(mockToday).not.toHaveBeenCalled();
    expect(mockPlan).not.toHaveBeenCalled();
  });

  it("exports only async functions", () => {
    for (const value of Object.values(homeActions)) {
      expect(typeof value).toBe("function");
      expect((value as { constructor: { name: string } }).constructor.name).toBe("AsyncFunction");
    }
  });
});
