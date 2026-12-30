import React from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("../../interview-actions", () => ({
  submitInterviewAnswer: jest.fn(),
  endInterviewEarly: jest.fn(),
  getMyInterviewSessions: jest.fn().mockResolvedValue([
    { id: "s1", role: "Dev", difficulty: "easy", status: "completed", score: 5, createdAt: "2025-01-01T00:00:00Z", skills: [] },
  ]),
  getMyInterviewDetail: jest.fn(),
  getLearningInsights: jest.fn().mockResolvedValue({
    overallSummary: "legacy summary",
    topics: [],
    basedOnSessionCount: 1,
    generatedAt: "2025-01-01T00:00:00Z",
  }),
  generateMyLearningInsights: jest.fn(),
}));
jest.mock("../../interview-progress-actions", () => ({
  getMyInterviewProgress: jest.fn().mockResolvedValue({ trend: [], topics: [], suggestions: [], hasAnswerData: false }),
  getMyRevisionTip: jest.fn(),
}));
jest.mock("../../interview-learning-plan-actions", () => ({
  getMyLearningPlan: jest.fn().mockResolvedValue({ plan: null, completedSessionCount: 0, stale: false }),
  generateMyLearningPlan: jest.fn(),
  setLearningPlanItemDone: jest.fn(),
}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/AudioRecorder", () => ({ __esModule: true, default: () => <div /> }));

let flags: { interview: { enabled: boolean; progressTracking?: boolean; learningPlan?: boolean } } = {
  interview: { enabled: true },
};
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

import * as actions from "../../interview-actions";
import MockInterviewPage from "../MockInterviewApp";

beforeEach(() => {
  Element.prototype.scrollTo = jest.fn();
  global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => null }) as unknown as typeof fetch;
});

describe("Learning Plan tab", () => {
  it("is shown after Progress when the flag is on", () => {
    flags = { interview: { enabled: true, progressTracking: true, learningPlan: true } };
    render(<MockInterviewPage />);
    const tabs = screen.getAllByRole("tab").map((t) => t.textContent);
    expect(tabs).toEqual(["Interview", "Report", "Progress", "Learning Plan"]);
  });

  it("is absent when the flag is off or missing", () => {
    flags = { interview: { enabled: true, learningPlan: false } };
    const { unmount } = render(<MockInterviewPage />);
    expect(screen.queryByRole("tab", { name: "Learning Plan" })).toBeNull();
    unmount();
    flags = { interview: { enabled: true } };
    render(<MockInterviewPage />);
    expect(screen.queryByRole("tab", { name: "Learning Plan" })).toBeNull();
  });

  it("moves the Report-tab plan card out when on, keeps it when off", async () => {
    flags = { interview: { enabled: true, learningPlan: true } };
    const { unmount } = render(<MockInterviewPage />);
    await screen.findByText("Past interviews", { exact: false }).catch(() => null);
    expect(screen.queryByText("Your learning plan")).toBeNull();
    unmount();

    flags = { interview: { enabled: true, learningPlan: false } };
    render(<MockInterviewPage />);
    expect(await screen.findByText("Your learning plan")).toBeInTheDocument();
  });
});

describe("feedback-screen learning plan button", () => {
  async function reachFeedback() {
    global.fetch = jest.fn().mockImplementation(async (url: string) =>
      url === "/api/interview/start"
        ? {
            ok: true,
            json: async () => ({
              sessionId: "s1",
              question: "Tell me about yourself",
              startedAt: new Date().toISOString(),
              durationMinutes: 30,
              resumeFileName: "cv.pdf",
            }),
          }
        : { ok: false, json: async () => null }
    ) as unknown as typeof fetch;
    (actions.endInterviewEarly as jest.Mock).mockResolvedValue({
      success: true,
      feedback: { summary: "Nice job", strengths: ["Clear"], improvements: ["Depth"], score: 8 },
    });
    const user = userEvent.setup();
    render(<MockInterviewPage />);
    await user.upload(screen.getByLabelText(/resume/i), new File(["x"], "cv.pdf", { type: "application/pdf" }));
    await user.type(screen.getByLabelText("Target role"), "Engineer");
    await user.click(screen.getByRole("button", { name: /start interview/i }));
    await screen.findByText("Tell me about yourself");
    await user.click(screen.getByRole("button", { name: /end interview/i }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: /end interview/i }));
    await screen.findByText("8/10");
    return user;
  }

  it("flag on: shows 'View my learning plan' which opens the Learning Plan tab", async () => {
    flags = { interview: { enabled: true, learningPlan: true } };
    const user = await reachFeedback();
    expect(screen.queryByRole("button", { name: /update my learning plan/i })).toBeNull();
    await user.click(screen.getByRole("button", { name: /view my learning plan/i }));
    expect(screen.getByRole("tab", { name: "Learning Plan" })).toHaveAttribute("aria-selected", "true");
  });

  it("flag off: keeps 'Update my learning plan'", async () => {
    flags = { interview: { enabled: true, learningPlan: false } };
    await reachFeedback();
    expect(screen.getByRole("button", { name: /update my learning plan/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /view my learning plan/i })).toBeNull();
  });
});
