import { act, renderHook, waitFor } from "@testing-library/react";
import { useHomeData } from "../useHomeData";

jest.mock("@/app/actions", () => ({
  getTopics: jest.fn().mockResolvedValue([]),
  getSubjects: jest.fn().mockResolvedValue([]),
  getTasks: jest.fn().mockResolvedValue([]),
  getSharedTopics: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/app/interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn() }));
jest.mock("@/app/interview-learning-plan-actions", () => ({ getMyLearningPlan: jest.fn() }));
jest.mock("@/app/daily-practice-actions", () => ({ getTodayPractice: jest.fn() }));
jest.mock("@/app/job-ready-actions", () => ({ getJobReadyState: jest.fn(), getReadinessSummary: jest.fn() }));
jest.mock("@/app/home-actions", () => ({ getHomeDashboard: jest.fn() }));

import * as jobReady from "@/app/job-ready-actions";
import { getHomeDashboard } from "@/app/home-actions";

const dash = getHomeDashboard as jest.Mock;
const idle = { status: "idle" };

const jr = jobReady as unknown as Record<string, jest.Mock>;
const enabled = { topics: false, tasks: false, shared: false, interview: false, jobReady: true };
const doneView = { enabled: true, generation: { status: "done", done: 3, total: 3, failed: 0 } };
const readiness = { enabled: true, totalCvTopics: 3, coveredCount: 0 };

beforeEach(() => {
  jest.clearAllMocks();
  jr.getJobReadyState.mockResolvedValue(doneView);
  jr.getReadinessSummary.mockResolvedValue(readiness);
  // The server aggregate: readiness only comes back when the flag is on and generation is done.
  dash.mockImplementation(async (req: { readiness: boolean }) => ({
    topics: idle, subjects: idle, tasks: idle, shared: idle, interview: idle,
    jobReady: { status: "ready", data: doneView },
    readiness: req.readiness ? { status: "ready", data: readiness } : idle,
    dailyPractice: idle, interviewProgress: idle, learningPlan: idle,
  }));
});

describe("useHomeData readiness source", () => {
  it("loads once the CV topics are done and the flag is on", async () => {
    const { result } = renderHook(() => useHomeData({ enabled: { ...enabled, readiness: true } }));
    await waitFor(() => expect(result.current.readiness.status).toBe("ready"));
    expect(result.current.readiness.data).toEqual(readiness);
    expect(dash).toHaveBeenCalledTimes(1);
    expect(dash.mock.calls[0][0]).toMatchObject({ jobReady: true, readiness: true });
  });

  it("is not fetched when the flag is off", async () => {
    const { result } = renderHook(() => useHomeData({ enabled: { ...enabled, readiness: false } }));
    await waitFor(() => expect(result.current.jobReady.status).toBe("ready"));
    expect(result.current.readiness.status).toBe("idle");
    expect(dash.mock.calls[0][0]).toMatchObject({ readiness: false });
  });

  it("is not fetched while CV topics are not done", async () => {
    const running = { enabled: true, generation: { status: "running", done: 1, total: 3, failed: 0 } };
    dash.mockResolvedValue({
      topics: idle, subjects: idle, tasks: idle, shared: idle, interview: idle,
      jobReady: { status: "ready", data: running },
      readiness: idle,
      dailyPractice: idle, interviewProgress: idle, learningPlan: idle,
    });
    const { result } = renderHook(() => useHomeData({ enabled: { ...enabled, readiness: true } }));
    await waitFor(() => expect(result.current.jobReady.status).toBe("ready"));
    expect(result.current.readiness.status).toBe("idle");
  });

  it("reports an error status when the fetch fails and can reload", async () => {
    dash.mockResolvedValueOnce({
      topics: idle, subjects: idle, tasks: idle, shared: idle, interview: idle,
      jobReady: { status: "ready", data: doneView },
      readiness: { status: "error" },
      dailyPractice: idle, interviewProgress: idle, learningPlan: idle,
    });
    const { result } = renderHook(() => useHomeData({ enabled: { ...enabled, readiness: true } }));
    await waitFor(() => expect(result.current.readiness.status).toBe("error"));
    act(() => result.current.readiness.reload());
    await waitFor(() => expect(result.current.readiness.status).toBe("ready"));
  });
});
