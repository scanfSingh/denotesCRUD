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
jest.mock("@/app/interview-learning-plan-actions", () => ({ getMyLearningPlan: jest.fn() }));
jest.mock("@/app/daily-practice-actions", () => ({ getTodayPractice: jest.fn() }));
jest.mock("@/app/job-ready-actions", () => ({ getJobReadyState: jest.fn(), getReadinessSummary: jest.fn() }));

import { getHomeDashboard } from "@/app/home-actions";
import * as actions from "@/app/actions";
import { getTodayPractice } from "@/app/daily-practice-actions";
import { getMyInterviewProgress } from "@/app/interview-progress-actions";
import { getMyLearningPlan } from "@/app/interview-learning-plan-actions";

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
    dailyPractice: idle,
    interviewProgress: idle,
    learningPlan: idle,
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
      dailyPractice: idle, interviewProgress: idle, learningPlan: idle,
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
      dailyPractice: idle, interviewProgress: idle, learningPlan: idle,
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
      dailyPractice: idle, interviewProgress: idle, learningPlan: idle,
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

  describe("daily practice and interview widget sources", () => {
    const widgetEnabled = {
      topics: false, tasks: false, shared: false, interview: false,
      dailyPractice: true, interviewProgress: true, learningPlan: true,
    };
    const emptyDash = {
      topics: idle, subjects: idle, tasks: idle, shared: idle, interview: idle, jobReady: idle, readiness: idle,
    };

    it("fills them from the one dashboard call without calling the original actions", async () => {
      dash.mockResolvedValue({
        ...emptyDash,
        dailyPractice: { status: "ready", data: { question: "q" } },
        interviewProgress: { status: "ready", data: { trend: [] } },
        learningPlan: { status: "ready", data: { plan: null } },
      });
      const { result } = renderHook(() => useHomeData({ enabled: widgetEnabled }));
      await waitFor(() => expect(result.current.dailyPractice.status).toBe("ready"));
      expect(dash).toHaveBeenCalledTimes(1);
      expect(dash).toHaveBeenCalledWith(
        expect.objectContaining({ dailyPractice: true, interviewProgress: true, learningPlan: true })
      );
      expect(result.current.dailyPractice.data).toEqual({ question: "q" });
      expect(result.current.interviewProgress.data).toEqual({ trend: [] });
      expect(result.current.learningPlan.status).toBe("ready");
      for (const fn of [getTodayPractice, getMyInterviewProgress, getMyLearningPlan]) {
        expect(fn).not.toHaveBeenCalled();
      }
    });

    it("errors them when the whole call fails and reloads each through its own action", async () => {
      dash.mockRejectedValue(new Error("network"));
      (getTodayPractice as jest.Mock).mockResolvedValue({ question: "again" });
      const { result } = renderHook(() => useHomeData({ enabled: widgetEnabled }));
      await waitFor(() => expect(result.current.dailyPractice.status).toBe("error"));
      expect(result.current.interviewProgress.status).toBe("error");
      expect(result.current.learningPlan.status).toBe("error");
      act(() => result.current.dailyPractice.reload());
      await waitFor(() => expect(result.current.dailyPractice.status).toBe("ready"));
      expect(result.current.dailyPractice.data).toEqual({ question: "again" });
      expect(getTodayPractice).toHaveBeenCalledTimes(1);
      expect(getMyInterviewProgress).not.toHaveBeenCalled();
      expect(getMyLearningPlan).not.toHaveBeenCalled();
    });

    it("lets a submit replace the card data", async () => {
      dash.mockResolvedValue({ ...emptyDash, dailyPractice: { status: "ready", data: { status: "assigned" } },
        interviewProgress: idle, learningPlan: idle });
      const { result } = renderHook(() => useHomeData({ enabled: widgetEnabled }));
      await waitFor(() => expect(result.current.dailyPractice.status).toBe("ready"));
      act(() => result.current.setDailyPractice({ status: "completed" } as never));
      expect(result.current.dailyPractice.data).toEqual({ status: "completed" });
    });
  });
});
