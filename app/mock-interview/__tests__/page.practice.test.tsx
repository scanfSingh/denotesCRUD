import React from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("../../interview-actions", () => ({
  submitInterviewAnswer: jest.fn(),
  retryInterviewAnswer: jest.fn(),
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
jest.mock("../../interview-progress-actions", () => ({
  getMyInterviewProgress: jest.fn(),
  getMyRevisionTip: jest.fn(),
}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/AudioRecorder", () => ({ __esModule: true, default: () => <div data-testid="recorder" /> }));
const mockFlags = { interview: { enabled: true, roundsPractice: true } };
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => mockFlags }));

import * as actions from "../../interview-actions";
import MockInterviewPage from "../page";

const a = actions as unknown as Record<string, jest.Mock>;
const fetchMock = jest.fn();
const fb = { score: 8, right: ["Good"], missing: ["More"], strong: ["Also"] };

function startResponse(over: Record<string, unknown> = {}) {
  return {
    ok: true,
    json: async () => ({
      sessionId: "s1",
      question: "First question",
      startedAt: new Date().toISOString(),
      durationMinutes: 30,
      resumeFileName: "cv.pdf",
      round: "technical",
      mode: "practice",
      adaptive: true,
      level: "medium",
      ...over,
    }),
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  mockFlags.interview.roundsPractice = true;
  Element.prototype.scrollTo = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/interview/start" ? startResponse() : { ok: false, json: async () => null }
  );
  a.getMyInterviewSessions.mockResolvedValue([]);
  a.getLearningInsights.mockResolvedValue(null);
});

const pdf = () => new File(["x"], "cv.pdf", { type: "application/pdf" });

describe("setup with the flag on", () => {
  it("shows pickers, Starting level, adaptive checkbox and the dynamic start label", async () => {
    const user = userEvent.setup();
    render(<MockInterviewPage />);
    expect(screen.getByRole("group", { name: "Which round?" })).toBeInTheDocument();
    expect(screen.getByText("Starting level")).toBeInTheDocument();
    expect(screen.getByRole("checkbox", { name: /adapt difficulty to my answers/i })).toBeChecked();
    expect(screen.getByText(/harder after strong answers, easier after weak ones/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Start technical practice · 30 min" })).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: /real interview/i }));
    await user.click(screen.getByRole("button", { name: "60 min Standard session" }));
    expect(screen.getByRole("button", { name: "Start technical interview · 60 min" })).toBeInTheDocument();
  });

  it("sends round, mode and adaptive in the start request", async () => {
    const user = userEvent.setup();
    render(<MockInterviewPage />);
    await user.upload(screen.getByLabelText(/resume/i), pdf());
    await user.click(screen.getByRole("radio", { name: /HR round/i }));
    await user.click(screen.getByRole("button", { name: /^Start HR round practice/ }));
    await screen.findByText("First question");
    const call = fetchMock.mock.calls.find((c) => c[0] === "/api/interview/start");
    const body = call![1].body as FormData;
    expect(body.get("round")).toBe("hr");
    expect(body.get("mode")).toBe("practice");
    expect(body.get("adaptive")).toBe("true");
  });
});

describe("flag off", () => {
  it("keeps the original setup screen and request", async () => {
    mockFlags.interview.roundsPractice = false;
    const user = userEvent.setup();
    render(<MockInterviewPage />);
    expect(screen.queryByRole("group", { name: "Which round?" })).not.toBeInTheDocument();
    expect(screen.queryByRole("checkbox", { name: /adapt difficulty/i })).not.toBeInTheDocument();
    await user.upload(screen.getByLabelText(/resume/i), pdf());
    await user.click(screen.getByRole("button", { name: /^start interview$/i }));
    await screen.findByText("First question");
    const body = fetchMock.mock.calls.find((c) => c[0] === "/api/interview/start")![1].body as FormData;
    expect(body.get("round")).toBeNull();
    expect(body.get("mode")).toBeNull();
  });
});

describe("practice interview", () => {
  async function start() {
    const user = userEvent.setup();
    render(<MockInterviewPage />);
    await user.upload(screen.getByLabelText(/resume/i), pdf());
    await user.click(screen.getByRole("button", { name: /^Start technical practice/ }));
    await screen.findByText("First question");
    return user;
  }

  it("shows chips, feedback, holds the next question and reveals it on Next", async () => {
    a.submitInterviewAnswer.mockResolvedValue({
      success: true,
      done: false,
      question: "Second question",
      feedback: fb,
      level: "medium",
      nextLevel: "hard",
      levelTrend: "harder",
    });
    const user = await start();
    expect(screen.getByText("Technical · Practice mode")).toBeInTheDocument();
    expect(screen.getByText("Question 1")).toBeInTheDocument();
    expect(screen.getByText(/Level: medium/)).toBeInTheDocument();
    await user.type(screen.getByLabelText("Your answer"), "my answer");
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByRole("region", { name: "Feedback on this answer" })).toBeInTheDocument();
    expect(screen.getByText("8 / 10")).toBeInTheDocument();
    expect(screen.getByText(/next one harder/)).toBeInTheDocument();
    expect(screen.queryByText("Second question")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next question" }));
    expect(screen.getByText("Second question")).toBeInTheDocument();
    expect(screen.getByText("Question 2")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Feedback on this answer" })).not.toBeInTheDocument();
  });

  it("falls back to 'Feedback unavailable' and Next still works", async () => {
    a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Second question", feedback: null });
    const user = await start();
    await user.type(screen.getByLabelText("Your answer"), "x");
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByText("Feedback unavailable for this answer")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Next question" }));
    expect(screen.getByText("Second question")).toBeInTheDocument();
  });

  it("retries the same question and shows new feedback", async () => {
    a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Second question", feedback: fb });
    a.retryInterviewAnswer.mockResolvedValue({
      success: true,
      feedback: { ...fb, score: 9 },
      bestScore: 9,
    });
    const user = await start();
    await user.type(screen.getByLabelText("Your answer"), "first");
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    await user.click(await screen.findByRole("button", { name: "Retry this question" }));
    await user.type(screen.getByLabelText("Your answer"), "second try");
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByText("9 / 10")).toBeInTheDocument();
    expect(a.retryInterviewAnswer).toHaveBeenCalledWith("s1", "second try");
    expect(a.submitInterviewAnswer).toHaveBeenCalledTimes(1);
  });

  it("real mode shows no feedback panel or practice chip", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      url === "/api/interview/start" ? startResponse({ mode: "real", adaptive: false }) : { ok: false, json: async () => null }
    );
    a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Second question" });
    const user = await start();
    expect(screen.queryByText(/Practice mode/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText("Your answer"), "x");
    await user.click(screen.getByRole("button", { name: "Submit answer" }));
    expect(await screen.findByText("Second question")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Feedback on this answer" })).not.toBeInTheDocument();
  });
});

describe("history labels", () => {
  it("shows round and mode for past sessions", async () => {
    a.getMyInterviewSessions.mockResolvedValue([
      {
        id: "x1",
        role: "Dev",
        difficulty: "easy",
        durationMinutes: 30,
        status: "completed",
        score: 7,
        createdAt: new Date().toISOString(),
        round: "behavioral",
        mode: "practice",
      },
    ]);
    render(<MockInterviewPage />);
    expect(await screen.findByText(/Behavioral · Practice/)).toBeInTheDocument();
  });
});
