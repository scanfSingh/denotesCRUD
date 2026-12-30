import { act, fireEvent, render, screen } from "@testing-library/react";
import type { JobReadyView } from "@/lib/jobReady/types";
import type { ReadinessView } from "@/lib/jobReady/readiness";

// The card with its real hooks; only fetch and the server actions are stand-ins.
jest.mock("@/app/actions", () => ({
  getTopics: jest.fn().mockResolvedValue([]),
  getSubjects: jest.fn().mockResolvedValue([]),
  getTasks: jest.fn().mockResolvedValue([]),
  getSharedTopics: jest.fn().mockResolvedValue([]),
}));
jest.mock("@/app/interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn() }));
jest.mock("@/app/interview-learning-plan-actions", () => ({ getMyLearningPlan: jest.fn() }));
jest.mock("@/app/daily-practice-actions", () => ({ getTodayPractice: jest.fn() }));
jest.mock("@/app/job-ready-actions", () => ({
  getJobReadyState: jest.fn(),
  getReadinessSummary: jest.fn(),
  dismissCvPrompt: jest.fn(),
}));
jest.mock("@/app/home-actions", () => ({ getHomeDashboard: jest.fn() }));
let mockFlags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => mockFlags }));

import * as jobReadyActions from "@/app/job-ready-actions";
import { getTopics } from "@/app/actions";
import { getHomeDashboard } from "@/app/home-actions";
import JobReadyCard from "../JobReadyCard";
import { STALL_MS } from "../useCvUpload";
import { READINESS_TIMEOUT_MS, useHomeData } from "../useHomeData";

const summary = jobReadyActions.getReadinessSummary as jest.Mock;
const topics = getTopics as jest.Mock;
const dashboard = getHomeDashboard as jest.Mock;
const mockFetch = () => global.fetch as jest.Mock;

const cvView = (status: string | null, done = 0): JobReadyView => ({
  enabled: true,
  aiConfigured: true,
  hasCv: status !== null,
  dismissed: false,
  skippedCount: 0,
  generation: status ? ({ status, done, total: 6, failed: 0 } as JobReadyView["generation"]) : null,
  feedbackAppend: true,
});
const readinessView = (coveredCount: number, totalCvTopics = 6): ReadinessView => ({
  enabled: true,
  totalCvTopics,
  coveredCount,
  weakCount: 0,
  averageScore: 7,
  topics: [],
  nextToRevise: [],
  hasInterviewData: true,
});
const OLD = "1 of 6";
const NEW = "2 of 6";
const PREPARING = "Preparing your readiness summary...";
const FAILED = "Couldn't load your readiness summary.";

function deferred() {
  let resolve!: (v: unknown) => void;
  const promise = new Promise((r) => (resolve = r));
  return { promise, resolve };
}
const reply = (view: JobReadyView) => ({ ok: true, json: async () => ({ view }) });

const renders: string[] = [];
function Home() {
  const readinessOn = mockFlags.jobReady.readinessSummary;
  const home = useHomeData({
    enabled: { topics: true, tasks: false, shared: false, interview: false, jobReady: true, readiness: readinessOn },
  });
  return (
    <div
      ref={(el) => {
        if (el) renders.push(el.textContent ?? "");
      }}
    >
      <JobReadyCard
        source={{ status: home.jobReady.status, data: home.jobReady.data }}
        setView={home.setJobReady}
        readiness={readinessOn ? home.readiness : undefined}
        onTopicsChanged={home.reloadTopics}
      />
    </div>
  );
}

const flush = (ms = 0) =>
  act(async () => {
    await jest.advanceTimersByTimeAsync(ms);
  });

async function open(view: JobReadyView, readiness: ReadinessView | null) {
  const idle = { status: "idle" };
  dashboard.mockResolvedValue({
    topics: { status: "ready", data: [] },
    subjects: { status: "ready", data: [] },
    tasks: idle,
    shared: idle,
    interview: idle,
    jobReady: { status: "ready", data: view },
    readiness: readiness ? { status: "ready", data: readiness } : idle,
    dailyPractice: idle,
    interviewProgress: idle,
    learningPlan: idle,
  });
  const utils = render(<Home />);
  await flush();
  return utils;
}
async function choose(label: RegExp) {
  fireEvent.change(screen.getByLabelText(label), {
    target: { files: [new File(["%PDF-"], "cv.pdf", { type: "application/pdf" })] },
  });
  await flush();
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  renders.length = 0;
  mockFlags = {
    jobReady: { cvOnboarding: true, readinessSummary: true },
    topics: { enabled: true },
    interview: { enabled: true, progressTracking: true },
  };
  global.fetch = jest.fn() as unknown as typeof fetch;
  summary.mockResolvedValue(readinessView(2));
});
afterEach(() => jest.useRealTimers());

describe("AC-2.1 the summary refreshes by itself", () => {
  it("goes from upload to the figures with one readiness request and no reload", async () => {
    const answer = deferred();
    const last = deferred();
    summary.mockReturnValue(answer.promise);
    mockFetch()
      .mockResolvedValueOnce(reply(cvView("planned")))
      .mockResolvedValueOnce(reply(cvView("running", 3)))
      .mockReturnValueOnce(last.promise);
    await open(cvView(null), null);
    await choose(/Upload CV/);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Creating topics, 3 of 6");
    expect(summary).not.toHaveBeenCalled();

    await act(async () => last.resolve(reply(cvView("done", 6))));
    await flush();
    expect(screen.getByText(PREPARING, { selector: "section *" })).toBeInTheDocument();
    // The same live region stays on the page, so each change is read.
    expect(screen.getByRole("status")).toBe(status);
    expect(status).toHaveTextContent(PREPARING);

    await act(async () => answer.resolve(readinessView(2)));
    expect(screen.getByText(NEW)).toBeInTheDocument();
    expect(status).toHaveTextContent("Your readiness summary is ready.");
    expect(summary).toHaveBeenCalledTimes(1);
    expect(topics).toHaveBeenCalledTimes(1);
    expect(dashboard).toHaveBeenCalledTimes(1);
    expect(renders.join()).not.toContain("CV topics ready");
  });

  it.each([
    ["after a run that ends with the same count", ["planned", "done"]],
    ["when the upload reply is already done", ["done"]],
  ])("Replace CV never shows the earlier figures, %s", async (_name, statuses) => {
    await open(cvView("done", 6), readinessView(1));
    expect(screen.getByText(OLD)).toBeInTheDocument();
    const answer = deferred();
    summary.mockReturnValue(answer.promise);
    const replies = statuses.map(() => deferred());
    replies.forEach((r) => mockFetch().mockReturnValueOnce(r.promise));
    await choose(/Replace CV/);
    renders.length = 0;
    for (let i = 0; i < statuses.length; i++) {
      const status = statuses[i];
      expect(screen.queryByText(OLD)).toBeNull();
      await act(async () => replies[i].resolve(reply(cvView(status, status === "done" ? 6 : 0))));
      await flush();
    }
    expect(screen.queryByText(OLD)).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(PREPARING);
    await act(async () => answer.resolve(readinessView(2)));
    expect(screen.getByText(NEW)).toBeInTheDocument();
    expect(summary).toHaveBeenCalledTimes(1);
    expect(renders.join()).not.toMatch(/1 of 6(?! topics)|CV topics ready/);
  });
});

it("AC-2.1 after Replace CV the card counts every CV topic, not only the ones just created", async () => {
  await open(cvView("done", 6), readinessView(1));
  mockFetch().mockResolvedValueOnce(reply(cvView("done", 0)));
  await choose(/Replace CV/);
  expect(screen.getByText("6 topics in From my CV.")).toBeInTheDocument();
});

it("AC-2.2 topics that were done when the page loaded cause no request and no announcement", async () => {
  await open(cvView("done", 6), readinessView(1));
  expect(screen.getByText(OLD)).toBeInTheDocument();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  expect(summary).not.toHaveBeenCalled();
  expect(topics).not.toHaveBeenCalled();
  expect(mockFetch()).not.toHaveBeenCalled();
});

describe("AC-2.4 the summary fails", () => {
  async function finishRun() {
    mockFetch().mockResolvedValue(reply(cvView("done", 6)));
    await open(cvView("running", 3), null);
  }

  it("rejected: shows the message; Retry repeats only that request and keeps focus in the card", async () => {
    summary.mockRejectedValueOnce(new Error("x"));
    await finishRun();
    expect(screen.getByRole("alert")).toHaveTextContent(FAILED);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    const [topicCalls, fetchCalls] = [topics.mock.calls.length, mockFetch().mock.calls.length];
    const answer = deferred();
    summary.mockReturnValue(answer.promise);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    await flush();
    expect(screen.getByRole("status")).toHaveTextContent(PREPARING);
    expect(screen.getByRole("heading", { name: "How job-ready am I?" })).toHaveFocus();
    await act(async () => answer.resolve(readinessView(2)));
    expect(screen.getByText(NEW)).toBeInTheDocument();
    expect(summary).toHaveBeenCalledTimes(2);
    expect([topics.mock.calls.length, mockFetch().mock.calls.length]).toEqual([topicCalls, fetchCalls]);
    expect(dashboard).toHaveBeenCalledTimes(1);
  });

  it("no answer: shows the message after 15 seconds; a late answer replaces it", async () => {
    const answer = deferred();
    summary.mockReturnValue(answer.promise);
    await finishRun();
    await flush(READINESS_TIMEOUT_MS - 100);
    expect(screen.queryByText(FAILED)).toBeNull();
    await flush(100);
    expect(screen.getByRole("alert")).toHaveTextContent(FAILED);
    await act(async () => answer.resolve(readinessView(2)));
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(screen.getByText(NEW)).toBeInTheDocument();
  });
});

it("AC-2.6 a stalled run offers Try again, which continues at the current count", async () => {
  mockFetch().mockReturnValue(new Promise(() => {}));
  await open(cvView("running", 3), null);
  await flush(STALL_MS);
  expect(screen.getByRole("alert")).toHaveTextContent("This is taking longer than expected.");
  expect(screen.getByRole("alert")).toHaveTextContent("3 of 6 topics created so far. They are saved.");
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await flush();
  expect(screen.getByRole("progressbar")).toHaveAttribute("aria-valuenow", "3");
  expect(screen.getByRole("heading", { name: "Get job ready" })).toHaveFocus();
});

describe("AC-2.7 without a summary to show", () => {
  it("flag off: CV topics ready, and no readiness request", async () => {
    mockFlags.jobReady.readinessSummary = false;
    mockFetch().mockResolvedValue(reply(cvView("done", 6)));
    await open(cvView("running", 3), null);
    expect(screen.getByRole("heading", { name: "CV topics ready" })).toBeInTheDocument();
    expect(summary).not.toHaveBeenCalled();
    expect(topics).toHaveBeenCalledTimes(1);
  });

  it("no CV topics: CV topics ready after the answer", async () => {
    summary.mockResolvedValue(readinessView(0, 0));
    mockFetch().mockResolvedValue(reply(cvView("done", 6)));
    await open(cvView("running", 3), null);
    expect(screen.getByRole("heading", { name: "CV topics ready" })).toBeInTheDocument();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("partial: refreshes the topics but not the summary", async () => {
    mockFetch().mockResolvedValue(reply(cvView("partial", 4)));
    await open(cvView("running", 3), null);
    expect(screen.getByRole("alert")).toHaveTextContent("Created 4 of 6 topics.");
    expect(summary).not.toHaveBeenCalled();
    expect(topics).toHaveBeenCalledTimes(1);
  });
});

it("a run that stops part-way refreshes the topics once, but not the summary", async () => {
  mockFetch()
    .mockResolvedValueOnce(reply(cvView("running", 3)))
    .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({ error: "Server said no." }) });
  await open(cvView("running", 0), null);
  expect(screen.getByRole("alert")).toHaveTextContent("Server said no.");
  expect(topics).toHaveBeenCalledTimes(1);
  expect(summary).not.toHaveBeenCalled();
});
