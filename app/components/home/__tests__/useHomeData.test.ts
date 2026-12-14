import { act, renderHook, waitFor } from "@testing-library/react";
import { useHomeData } from "../useHomeData";

jest.mock("@/app/home-actions", () => ({ getHomeDashboard: jest.fn() }));
jest.mock("@/app/actions", () => ({
  getTopics: jest.fn(),
  getSubjects: jest.fn(),
  getTasks: jest.fn(),
  getSharedTopics: jest.fn(),
}));
jest.mock("@/app/interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn() }));
jest.mock("@/app/job-ready-actions", () => ({ getJobReadyState: jest.fn(), getReadinessSummary: jest.fn() }));

import { getHomeDashboard } from "@/app/home-actions";
import * as actions from "@/app/actions";

const dash = getHomeDashboard as jest.Mock;
const act_ = actions as unknown as Record<string, jest.Mock>;
const idle = { status: "idle" };
const enabledAll = { topics: true, tasks: true, shared: true, interview: true };

beforeEach(() => {
  jest.clearAllMocks();
  dash.mockResolvedValue({
    topics: { status: "ready", data: [{ _id: "t" }] },
    subjects: { status: "ready", data: [{ _id: "s" }] },
    tasks: { status: "ready", data: [{ _id: "k" }] },
    shared: { status: "ready", data: [] },
    interview: { status: "ready", data: [5] },
    jobReady: idle,
    readiness: idle,
  });
});

describe("useHomeData", () => {
  it("loads every source with a single aggregated call", async () => {
    const { result } = renderHook(() => useHomeData({ enabled: enabledAll }));
    await waitFor(() => expect(result.current.topics.status).toBe("ready"));
    expect(dash).toHaveBeenCalledTimes(1);
    expect(dash).toHaveBeenCalledWith(expect.objectContaining({ topics: true, tasks: true, shared: true, interview: true }));
    expect(result.current.topics.data).toEqual([{ _id: "t" }]);
    expect(result.current.interview.data).toEqual([5]);
    expect(result.current.jobReady.status).toBe("idle");
    for (const name of ["getTopics", "getSubjects", "getTasks", "getSharedTopics"]) expect(act_[name]).not.toHaveBeenCalled();
  });

  it("leaves disabled sources idle", async () => {
    dash.mockResolvedValue({
      topics: idle, subjects: idle, tasks: { status: "ready", data: [] }, shared: idle, interview: idle,
      jobReady: idle, readiness: idle,
    });
    const { result } = renderHook(() =>
      useHomeData({ enabled: { topics: false, tasks: true, shared: false, interview: false } })
    );
    expect(result.current.topics.status).toBe("idle");
    await waitFor(() => expect(result.current.tasks.status).toBe("ready"));
    expect(dash).toHaveBeenCalledWith(expect.objectContaining({ topics: false, tasks: true }));
    expect(result.current.topics.status).toBe("idle");
  });

  it("makes no call when nothing is enabled", async () => {
    const { result } = renderHook(() =>
      useHomeData({ enabled: { topics: false, tasks: false, shared: false, interview: false } })
    );
    expect(result.current.tasks.status).toBe("idle");
    expect(dash).not.toHaveBeenCalled();
  });

  it("marks a failed section as error without affecting others", async () => {
    dash.mockResolvedValue({
      topics: { status: "ready", data: [] }, subjects: { status: "ready", data: [] },
      tasks: { status: "error" }, shared: idle, interview: idle, jobReady: idle, readiness: idle,
    });
    const { result } = renderHook(() => useHomeData({ enabled: enabledAll }));
    await waitFor(() => expect(result.current.tasks.status).toBe("error"));
    expect(result.current.topics.status).toBe("ready");
  });

  it("marks every requested section as error when the call itself fails", async () => {
    dash.mockRejectedValue(new Error("network"));
    const { result } = renderHook(() => useHomeData({ enabled: enabledAll }));
    await waitFor(() => expect(result.current.topics.status).toBe("error"));
    expect(result.current.subjects.status).toBe("error");
    expect(result.current.tasks.status).toBe("error");
    expect(result.current.shared.status).toBe("error");
    expect(result.current.interview.status).toBe("error");
    expect(result.current.jobReady.status).toBe("idle");
  });

  it("reloads only the one section", async () => {
    dash.mockResolvedValue({
      topics: { status: "ready", data: [] }, subjects: { status: "ready", data: [] },
      tasks: { status: "error" }, shared: idle, interview: idle, jobReady: idle, readiness: idle,
    });
    act_.getTasks.mockResolvedValue([{ _id: "new" }]);
    const { result } = renderHook(() => useHomeData({ enabled: enabledAll }));
    await waitFor(() => expect(result.current.tasks.status).toBe("error"));
    act(() => result.current.tasks.reload());
    expect(result.current.tasks.status).toBe("loading");
    await waitFor(() => expect(result.current.tasks.status).toBe("ready"));
    expect(result.current.tasks.data).toEqual([{ _id: "new" }]);
    expect(act_.getTasks).toHaveBeenCalledTimes(1);
    expect(act_.getTopics).not.toHaveBeenCalled();
    expect(dash).toHaveBeenCalledTimes(1);
  });
});
