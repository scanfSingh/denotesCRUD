import { renderHook, waitFor } from "@testing-library/react";
import { useHomeData } from "../useHomeData";

jest.mock("@/app/actions", () => ({
  getTopics: jest.fn().mockResolvedValue([]),
  getSubjects: jest.fn().mockResolvedValue([]),
  getTasks: jest.fn().mockResolvedValue([]),
  getSharedTopics: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/app/interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn() }));
jest.mock("@/app/job-ready-actions", () => ({ getJobReadyState: jest.fn(), getReadinessSummary: jest.fn() }));

import * as jobReady from "@/app/job-ready-actions";

const jr = jobReady as unknown as Record<string, jest.Mock>;
const enabled = { topics: false, tasks: false, shared: false, interview: false, jobReady: true };
const doneView = { enabled: true, generation: { status: "done", done: 3, total: 3, failed: 0 } };
const readiness = { enabled: true, totalCvTopics: 3, coveredCount: 0 };

beforeEach(() => {
  jest.clearAllMocks();
  jr.getJobReadyState.mockResolvedValue(doneView);
  jr.getReadinessSummary.mockResolvedValue(readiness);
});

describe("useHomeData readiness source", () => {
  it("loads once the CV topics are done and the flag is on", async () => {
    const { result } = renderHook(() => useHomeData({ enabled: { ...enabled, readiness: true } }));
    await waitFor(() => expect(result.current.readiness.status).toBe("ready"));
    expect(result.current.readiness.data).toEqual(readiness);
    expect(jr.getReadinessSummary).toHaveBeenCalledTimes(1);
  });

  it("is not fetched when the flag is off", async () => {
    const { result } = renderHook(() => useHomeData({ enabled: { ...enabled, readiness: false } }));
    await waitFor(() => expect(result.current.jobReady.status).toBe("ready"));
    expect(result.current.readiness.status).toBe("idle");
    expect(jr.getReadinessSummary).not.toHaveBeenCalled();
  });

  it("is not fetched while CV topics are not done", async () => {
    jr.getJobReadyState.mockResolvedValue({ enabled: true, generation: { status: "running", done: 1, total: 3, failed: 0 } });
    const { result } = renderHook(() => useHomeData({ enabled: { ...enabled, readiness: true } }));
    await waitFor(() => expect(result.current.jobReady.status).toBe("ready"));
    expect(result.current.readiness.status).toBe("idle");
    expect(jr.getReadinessSummary).not.toHaveBeenCalled();
  });

  it("reports an error status when the fetch fails and can reload", async () => {
    jr.getReadinessSummary.mockRejectedValueOnce(new Error("x"));
    const { result } = renderHook(() => useHomeData({ enabled: { ...enabled, readiness: true } }));
    await waitFor(() => expect(result.current.readiness.status).toBe("error"));
    result.current.readiness.reload();
    await waitFor(() => expect(result.current.readiness.status).toBe("ready"));
  });
});
