import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("../../interview-actions", () => ({
  submitInterviewAnswer: jest.fn(),
  continueInterview: jest.fn(),
  retryInterviewAnswer: jest.fn(),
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
let mockSpeak: (text: string) => void;
jest.mock("../../components/AudioRecorder", () => ({
  __esModule: true,
  default: (props: { onTranscriptionComplete: (text: string) => void }) => {
    mockSpeak = props.onTranscriptionComplete;
    return null;
  },
}));
jest.mock("../../components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({ interview: { enabled: true, roundsPractice: true, finishRecovery: true } }),
}));

import * as actions from "../../interview-actions";
import { answerCounter, answerTooLong } from "@/lib/interview/messages";
import MockInterviewPage from "../MockInterviewApp";

const a = actions as unknown as Record<string, jest.Mock>;
const text = (n: number) => "x".repeat(n);
const box = () => screen.getByRole<HTMLTextAreaElement>("textbox", { name: "Your answer" });
/** The visible counter; the status for screen readers repeats the same words. */
const counter = () => document.getElementById("answer-counter");
const slot = () => screen.getAllByRole("status")[0];
const spoken = () => screen.getAllByRole("status")[1];
const type = (value: string) => fireEvent.change(box(), { target: { value } });
const send = () => fireEvent.click(screen.getByRole("button", { name: "Submit answer" }));

async function start(mode: "practice" | "real" = "real") {
  global.fetch = jest.fn(async (url: string) =>
    url === "/api/interview/start"
      ? {
          ok: true,
          json: async () => ({
            sessionId: "s1",
            question: "First question",
            startedAt: new Date().toISOString(),
            durationMinutes: 30,
            round: "technical",
            mode,
            adaptive: false,
            level: "medium",
          }),
        }
      : { ok: false, json: async () => null }
  ) as unknown as typeof fetch;
  const user = userEvent.setup();
  render(<MockInterviewPage />);
  await user.upload(screen.getByLabelText(/resume/i), new File(["x"], "cv.pdf", { type: "application/pdf" }));
  await user.type(screen.getByLabelText("Target role"), "Engineer");
  await user.click(screen.getByRole("button", { name: /^Start technical/ }));
  await screen.findByText("First question");
  return user;
}

beforeEach(() => {
  jest.resetAllMocks();
  Element.prototype.scrollTo = jest.fn();
  Element.prototype.scrollIntoView = jest.fn();
  a.getMyInterviewSessions.mockResolvedValue([]);
  a.getLearningInsights.mockResolvedValue(null);
});
afterEach(() => jest.useRealTimers());

it("shows the counter from 9,000 trimmed characters and marks the box over 10,000", async () => {
  await start();
  type(` ${text(8_999)} `);
  expect(counter()).toBeNull();
  expect(box()).not.toHaveAttribute("aria-describedby");

  type(` ${text(9_000)} `);
  expect(counter()).toHaveTextContent("9,000 of 10,000 characters");
  expect(box()).toHaveAccessibleDescription("9,000 of 10,000 characters");
  expect(box()).not.toHaveAttribute("aria-invalid");

  type(text(10_000));
  expect(box()).not.toHaveAttribute("aria-invalid");

  type(text(10_001));
  expect(counter()).toHaveTextContent("10,001 of 10,000 characters");
  expect(counter()).toHaveClass("text-red-400");
  expect(box()).toHaveAttribute("aria-invalid", "true");
});

it("keeps pasted and spoken text whole", async () => {
  const user = await start();
  await user.click(box());
  await user.paste(text(10_100));
  expect(box().value).toBe(text(10_100));
  await user.click(screen.getByRole("button", { name: "Speak" }));
  act(() => mockSpeak("and more"));
  expect(box().value).toBe(`${text(10_100)} and more`);
});

it("refuses a long answer without sending it, and removes the refusal once the text fits", async () => {
  await start();
  type(` ${text(10_250)} `);
  send();
  await waitFor(() => expect(slot()).toHaveTextContent(answerTooLong(10_250)));
  await waitFor(() => expect(box()).toHaveFocus());
  expect(box().value).toBe(` ${text(10_250)} `);
  expect(a.submitInterviewAnswer).not.toHaveBeenCalled();

  type(text(10_100));
  expect(slot()).toHaveTextContent(answerTooLong(10_250));
  type(text(10_000));
  expect(slot()).toBeEmptyDOMElement();

  a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Second question" });
  send();
  await screen.findByText("Second question");
  expect(a.submitInterviewAnswer).toHaveBeenCalledWith("s1", { text: text(10_000), turnIndex: 0 });
});

it("announces the same refusal again", async () => {
  await start();
  type(text(10_001));
  send();
  await waitFor(() => expect(slot()).toHaveTextContent(answerTooLong(10_001)));
  send();
  expect(slot()).toBeEmptyDOMElement();
  await waitFor(() => expect(slot()).toHaveTextContent(answerTooLong(10_001)));
});

it("shows a refusal from the server the same way", async () => {
  await start();
  a.submitInterviewAnswer.mockResolvedValue({
    success: false,
    code: "ANSWER_TOO_LONG",
    error: answerTooLong(10_001),
  });
  type("Mine");
  send();
  await waitFor(() => expect(slot()).toHaveTextContent(answerTooLong(10_001)));
  expect(box().value).toBe("Mine");
  await waitFor(() => expect(box()).toHaveFocus());
  type("Mine, shorter");
  expect(slot()).toBeEmptyDOMElement();
});

it("refuses a long practice retry and stays in retry mode", async () => {
  const user = await start("practice");
  a.submitInterviewAnswer.mockResolvedValue({
    success: true,
    done: false,
    question: "Second question",
    feedback: { score: 5, right: [], missing: [], strong: [] },
  });
  type("Mine");
  send();
  await user.click(await screen.findByRole("button", { name: /retry this question/i }));
  type(text(10_001));
  send();
  await waitFor(() => expect(slot()).toHaveTextContent(answerTooLong(10_001)));
  expect(a.retryInterviewAnswer).not.toHaveBeenCalled();
  expect(box().value).toBe(text(10_001));
  expect(screen.getByRole("button", { name: "Back to feedback" })).toBeInTheDocument();
});

it("sends a longer answer that is already saved again for its missing question", async () => {
  const saved = text(12_000);
  global.fetch = jest.fn().mockResolvedValue({ ok: false, json: async () => null }) as unknown as typeof fetch;
  a.getMyInterviewSessions.mockResolvedValue([
    {
      id: "old", role: "Backend", difficulty: "easy", durationMinutes: 30, status: "in_progress", answeredCount: 1,
      createdAt: new Date().toISOString(), round: "technical", mode: "real", remainingMs: 1_200_000, canContinue: true,
    },
  ]);
  a.continueInterview.mockResolvedValue({
    success: true,
    turns: [{ question: "First question", answer: saved }],
    remainingMs: 1_200_000,
  });
  a.submitInterviewAnswer.mockResolvedValueOnce({
    success: false,
    code: "QUESTION_FAILED",
    stage: "question",
    answerSaved: true,
    error: "No question yet",
  });
  a.submitInterviewAnswer.mockResolvedValueOnce({ success: true, done: false, question: "Second question" });
  const user = userEvent.setup();
  render(<MockInterviewPage />);
  await user.click(screen.getByRole("tab", { name: "Report" }));
  await user.click(await screen.findByRole("button", { name: /^Continue/ }));
  await user.click(await screen.findByRole("button", { name: "Try again" }));
  await screen.findByText("Second question");
  expect(a.submitInterviewAnswer.mock.calls).toEqual([
    ["old", { text: saved, turnIndex: 0 }],
    ["old", { text: saved, turnIndex: 0 }],
  ]);
});

it("tells screen readers only about crossing 9,000 or 10,000, after a pause of a second", async () => {
  await start();
  jest.useFakeTimers();
  const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
  expect(spoken()).toBeEmptyDOMElement();

  type(text(9_000));
  wait(900);
  type(text(9_010));
  wait(900);
  expect(spoken()).toBeEmptyDOMElement();
  wait(100);
  expect(spoken()).toHaveTextContent(answerCounter(9_010));

  type(text(9_500));
  wait(1_000);
  expect(spoken()).toHaveTextContent(answerCounter(9_010));

  type(text(10_001));
  wait(1_000);
  expect(spoken()).toHaveTextContent(answerCounter(10_001));

  type(text(9_900));
  wait(1_000);
  expect(spoken()).toHaveTextContent(answerCounter(9_900));

  type("short");
  wait(1_000);
  expect(spoken()).toBeEmptyDOMElement();
});
