import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("../../interview-actions", () => ({
  submitInterviewAnswer: jest.fn(),
  endInterviewEarly: jest.fn(),
  getMyInterviewSessions: jest.fn(),
  getMyInterviewDetail: jest.fn(),
  getLearningInsights: jest.fn(),
  generateMyLearningInsights: jest.fn(),
}));
jest.mock("../../interview-learning-plan-actions", () => ({}));
jest.mock("../../interview-progress-actions", () => ({}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/AudioRecorder", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({ interview: { enabled: true } }),
}));

import * as actions from "../../interview-actions";
import MockInterviewApp from "../MockInterviewApp";

const a = actions as unknown as Record<string, jest.Mock>;
const feedback = { summary: "s", strengths: [], improvements: [], score: 6 };

beforeEach(() => {
  jest.resetAllMocks();
  Element.prototype.scrollTo = jest.fn();
  global.fetch = jest.fn(async (url: string) =>
    url === "/api/interview/start"
      ? {
          ok: true,
          json: async () => ({ sessionId: "s1", question: "Q1", startedAt: new Date().toISOString(), durationMinutes: 30 }),
        }
      : { ok: false, json: async () => null }
  ) as unknown as typeof fetch;
  a.getMyInterviewSessions.mockResolvedValue([]);
  a.getLearningInsights.mockResolvedValue(null);
});

it("offers Download PDF on the feedback screen", async () => {
  const user = userEvent.setup();
  a.endInterviewEarly.mockResolvedValue({ success: true, feedback });
  render(<MockInterviewApp />);
  await user.upload(screen.getByLabelText(/resume/i), new File(["x"], "cv.pdf", { type: "application/pdf" }));
  await user.type(screen.getByLabelText("Target role"), "Engineer");
  await user.click(screen.getByRole("button", { name: /start interview/i }));
  await screen.findByText("Q1");
  await user.click(screen.getByRole("button", { name: /end interview/i }));
  const dialog = screen.queryByRole("alertdialog");
  if (dialog) await user.click(screen.getAllByRole("button", { name: /end interview/i }).pop() as HTMLElement);
  expect(await screen.findByRole("link", { name: "Download PDF" })).toHaveAttribute("href", "/reports/interview/s1");
});

it("offers Download PDF on a past interview", async () => {
  const user = userEvent.setup();
  const past = { id: "p1", role: "Engineer", difficulty: "easy", durationMinutes: 30, createdAt: new Date().toISOString(), status: "completed", score: 6 };
  a.getMyInterviewSessions.mockResolvedValue([past]);
  a.getMyInterviewDetail.mockResolvedValue({ ...past, feedback, turns: [] });
  render(<MockInterviewApp />);
  await user.click(screen.getByRole("tab", { name: "Report" }));
  await user.click(await screen.findByRole("button", { name: /Engineer/ }));
  expect(await screen.findByRole("link", { name: "Download PDF" })).toHaveAttribute("href", "/reports/interview/p1");
});
