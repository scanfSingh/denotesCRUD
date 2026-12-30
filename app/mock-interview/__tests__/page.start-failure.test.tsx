import React from "react";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("../../interview-actions", () => ({
  getMyInterviewSessions: jest.fn(),
  getLearningInsights: jest.fn(),
  generateMyLearningInsights: jest.fn(),
}));
jest.mock("../../interview-learning-plan-actions", () => ({}));
jest.mock("../../interview-progress-actions", () => ({}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/AudioRecorder", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => ({ interview: { enabled: true } }) }));

import * as actions from "../../interview-actions";
import MockInterviewPage from "../MockInterviewApp";

const a = actions as unknown as Record<string, jest.Mock>;
/** Without "Your CV is saved.": the page can't know that. */
const NOT_STARTED = "We couldn't start your interview just now. Please try again in a few minutes.";
const OFF = "Mock interviews are switched off right now.";
const notJson = async () => {
  throw new SyntaxError("Unexpected token '<'");
};
const startReply = jest.fn();

beforeEach(() => {
  jest.resetAllMocks();
  Element.prototype.scrollTo = jest.fn();
  global.fetch = jest.fn((url: string) =>
    url === "/api/interview/start" ? startReply() : Promise.resolve({ ok: false, json: async () => null })
  ) as unknown as typeof fetch;
  a.getMyInterviewSessions.mockResolvedValue([]);
  a.getLearningInsights.mockResolvedValue(null);
});

async function fill() {
  const user = userEvent.setup();
  render(<MockInterviewPage />);
  await user.upload(screen.getByLabelText(/resume/i), new File(["x"], "cv.pdf", { type: "application/pdf" }));
  await user.type(screen.getByLabelText("Target role"), "Backend");
  return user;
}

it.each([
  ["the text from the server", async () => ({ ok: false, status: 404, json: async () => ({ error: OFF }) }), OFF],
  ["a general text for a reply that is not JSON", async () => ({ ok: false, status: 504, json: notJson }), NOT_STARTED],
  ["a general text for a success that is not JSON", async () => ({ ok: true, status: 200, json: notJson }), NOT_STARTED],
  ["a general text for a lost reply", async () => { throw new TypeError("Failed to fetch"); }, NOT_STARTED],
])("announces %s and keeps the form", async (_name, reply, text) => {
  const user = await fill();
  startReply.mockImplementation(reply);
  await user.click(screen.getByRole("button", { name: "Start interview" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(text);
  expect(screen.getByRole("alert").textContent).toBe(text);
  expect(screen.getByLabelText("Target role")).toHaveValue("Backend");
  expect(screen.getByText("cv.pdf")).toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Start interview" })).toHaveFocus();
});

it("keeps focus on the button while starting and starts only once", async () => {
  const user = await fill();
  let reply!: (value: unknown) => void;
  startReply.mockReturnValue(new Promise((resolve) => (reply = resolve)));
  await user.click(screen.getByRole("button", { name: "Start interview" }));
  const button = screen.getByRole("button", { name: /analysing your resume/i });
  expect(button).toHaveAttribute("aria-disabled", "true");
  expect(button).toBeEnabled();
  expect(button).toHaveFocus();
  await user.keyboard("{Enter}");
  await user.click(button);
  expect(startReply).toHaveBeenCalledTimes(1);
  await act(async () => reply({ ok: false, status: 503, json: async () => ({ error: "Later" }) }));
  expect(button).not.toHaveAttribute("aria-disabled");
  expect(button).toHaveFocus();
});

it("shows the learning plan text when its reply is lost", async () => {
  a.getMyInterviewSessions.mockResolvedValue([
    { id: "1", role: "Dev", difficulty: "easy", durationMinutes: 30, status: "completed", answeredCount: 1, score: 5, createdAt: "2025-01-01T00:00:00Z" },
  ]);
  a.generateMyLearningInsights.mockRejectedValue(new Error("An unexpected response was received from the server."));
  const user = userEvent.setup();
  render(<MockInterviewPage />);
  await user.click(screen.getByRole("tab", { name: "Report" }));
  await user.click(await screen.findByRole("button", { name: "Generate" }));
  expect(
    await screen.findByText("We couldn't create your learning plan just now. Please try again in a few minutes.")
  ).toBeInTheDocument();
});
