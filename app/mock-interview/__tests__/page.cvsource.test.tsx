import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import { PrivacyLinkProvider } from "../../components/PrivacyLink";
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("../../interview-actions", () => ({
  submitInterviewAnswer: jest.fn(),
  endInterviewEarly: jest.fn(),
  getMyInterviewSessions: jest.fn(),
  getMyInterviewDetail: jest.fn(),
  getLearningInsights: jest.fn(),
  generateMyLearningInsights: jest.fn(),
}));
jest.mock("../../interview-learning-plan-actions", () => ({
  getMyLearningPlan: jest.fn().mockResolvedValue({ plan: null, completedSessionCount: 0, stale: false }),
  generateMyLearningPlan: jest.fn(),
  setLearningPlanItemDone: jest.fn(),
}));
jest.mock("../../interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn(), getMyRevisionTip: jest.fn() }));
jest.mock("@/app/job-ready-actions", () => ({ getJobReadyState: jest.fn() }));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/AudioRecorder", () => ({ __esModule: true, default: () => null }));
let flags: Record<string, Record<string, boolean>>;
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

import * as actions from "../../interview-actions";
import * as jobReady from "@/app/job-ready-actions";
import MockInterviewPage from "../MockInterviewApp";

const a = actions as unknown as Record<string, jest.Mock>;
const jr = jobReady as unknown as Record<string, jest.Mock>;
const fetchMock = jest.fn();

let startBody: Record<string, unknown>;

beforeEach(() => {
  jest.resetAllMocks();
  Element.prototype.scrollTo = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  flags = {
    interview: { enabled: true, progressTracking: true },
    jobReady: { cvOnboarding: true, interviewFeedback: true },
    topics: { enabled: true },
  };
  startBody = { resumeSource: "saved", cvTopicCount: 4 };
  fetchMock.mockImplementation(async (url: string) => {
    if (url === "/api/interview/resume") {
      return { ok: true, json: async () => ({ resumeFileName: "saved-cv.pdf", updatedAt: "2026-01-01T00:00:00Z" }) };
    }
    return {
      ok: true,
      json: async () => ({
        sessionId: "s1",
        question: "Tell me about yourself",
        startedAt: new Date().toISOString(),
        durationMinutes: 30,
        resumeFileName: "saved-cv.pdf",
        ...startBody,
      }),
    };
  });
  a.getMyInterviewSessions.mockResolvedValue([]);
  a.getLearningInsights.mockResolvedValue(null);
  jr.getJobReadyState.mockResolvedValue({ enabled: true, generation: { status: "done", done: 4, total: 4, failed: 0 } });
});

describe("setup screen CV source", () => {
  it("says the saved CV is used and how many CV topics will be covered", async () => {
    render(<MockInterviewPage />);
    expect(await screen.findByText("Using your saved CV: saved-cv.pdf. 4 CV topics will be covered.")).toBeInTheDocument();
    expect(screen.getByText("Comma-separated. Leave blank to cover your CV topics.")).toBeInTheDocument();
  });

  it("starts with no file and no skills typed", async () => {
    const user = userEvent.setup();
    render(<MockInterviewPage />);
    await screen.findByText(/Using your saved CV/);
    await user.type(screen.getByLabelText("Target role"), "Engineer");
    await user.click(screen.getByRole("button", { name: /start interview/i }));
    await screen.findByText("Tell me about yourself");
    const [, init] = fetchMock.mock.calls.find((c) => c[0] === "/api/interview/start") as [string, { body: FormData }];
    expect(init.body.get("skills")).toBe("");
    expect(init.body.get("resume")).toBeNull();
  });

  it("names the chosen file and says CV topics still track scores", async () => {
    const user = userEvent.setup();
    render(<MockInterviewPage />);
    await screen.findByText(/Using your saved CV/);
    await user.click(screen.getByRole("button", { name: "Replace" }));
    await user.upload(screen.getByLabelText(/resume/i), new File(["x"], "other.pdf", { type: "application/pdf" }));
    expect(
      screen.getByText("Using uploaded file: other.pdf for this interview. Your CV topics still track your scores.")
    ).toBeInTheDocument();
  });

  it("after starting with an uploaded file the interview shows which file is used", async () => {
    startBody = { resumeSource: "upload", cvTopicCount: 4, resumeFileName: "other.pdf" };
    const user = userEvent.setup();
    render(<MockInterviewPage />);
    await screen.findByText(/Using your saved CV/);
    await user.click(screen.getByRole("button", { name: "Replace" }));
    await user.upload(screen.getByLabelText(/resume/i), new File(["x"], "other.pdf", { type: "application/pdf" }));
    await user.type(screen.getByLabelText("Target role"), "Engineer");
    await user.click(screen.getByRole("button", { name: /start interview/i }));
    await screen.findByText("Tell me about yourself");
    expect(screen.getByText("Using uploaded file: other.pdf")).toBeInTheDocument();
  });

  it("omits the topic count when there are no CV topics", async () => {
    jr.getJobReadyState.mockResolvedValue({ enabled: true, generation: null });
    render(<MockInterviewPage />);
    expect(await screen.findByText("Using your saved CV: saved-cv.pdf.")).toBeInTheDocument();
    expect(screen.getByText(/Leave blank to let it infer from your resume/)).toBeInTheDocument();
  });

  it("flag off: no CV source copy", async () => {
    flags.jobReady.interviewFeedback = false;
    render(<MockInterviewPage />);
    await screen.findByText("saved-cv.pdf");
    await waitFor(() => expect(fetchMock).toHaveBeenCalledWith("/api/interview/resume"));
    expect(screen.queryByText(/Using your saved CV/)).toBeNull();
    expect(screen.queryByText(/CV topics will be covered/)).toBeNull();
  });
});

it("links to the privacy page under a saved CV and under the file field", async () => {
  const user = userEvent.setup();
  render(<PrivacyLinkProvider published><MockInterviewPage /></PrivacyLinkProvider>);
  await screen.findByText(/Using your saved CV/);
  expect(screen.getByRole("link", { name: "How denotes handles your data (opens in a new tab)" })).toHaveAttribute("target", "_blank");
  await user.click(screen.getByRole("button", { name: "Replace" }));
  const link = screen.getByRole("link", { name: "How denotes handles your data (opens in a new tab)" });
  expect(link.closest("label")).toBeNull();
});
