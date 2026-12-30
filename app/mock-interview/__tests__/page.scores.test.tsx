import React from "react";
import { render, screen, within } from "@testing-library/react";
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
const mockFlags = { interview: { enabled: true, roundsPractice: true } };
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => mockFlags }));

import * as actions from "../../interview-actions";
import MockInterviewApp from "../MockInterviewApp";

const a = actions as unknown as Record<string, jest.Mock>;
const feedback = { summary: "Nice job", strengths: ["Clear"], improvements: ["Depth"], score: 6 };
const detail = (over = {}) => ({
  id: "s1", role: "Engineer", difficulty: "easy", durationMinutes: 30, createdAt: "2026-05-01T10:00:00Z",
  round: "technical", mode: "real", feedback, scores: "ready",
  turns: [{ question: "Why Node?", answer: "Async", score: 4, tip: "Name an example." }, { question: "Why SQL?", answer: "Joins" }],
  ...over,
});
const list = (name = "Transcript") => {
  const heading = screen.getByRole("heading", { name, level: 3 });
  return { heading, items: within(heading.parentElement as HTMLElement).getAllByRole("listitem").filter((li) => /^Question/.test(li.textContent ?? "")) };
};
const SCORED = [
  "Question 1: Why Node?Your answer: AsyncScore: 4/10Tip: Name an example.",
  "Question 2: Why SQL?Your answer: JoinsNot scored",
];

beforeEach(() => {
  jest.resetAllMocks();
  mockFlags.interview.roundsPractice = true;
  Element.prototype.scrollTo = jest.fn();
  global.fetch = jest.fn(async (url: string) =>
    url === "/api/interview/start"
      ? { ok: true, json: async () => ({ sessionId: "s1", question: "Why Node?", startedAt: new Date().toISOString(), durationMinutes: 30, mode: "real", round: "technical", adaptive: false }) }
      : { ok: false, json: async () => null }
  ) as unknown as typeof fetch;
  a.getMyInterviewSessions.mockResolvedValue([]);
  a.getLearningInsights.mockResolvedValue(null);
});

async function start() {
  const user = userEvent.setup();
  render(<MockInterviewApp />);
  await user.upload(screen.getByLabelText(/resume/i), new File(["x"], "cv.pdf", { type: "application/pdf" }));
  await user.type(screen.getByLabelText(/target role/i), "Engineer");
  await user.click(screen.getByRole("button", { name: /^Start technical/ }));
  await screen.findByText("Why Node?");
  return user;
}
async function end(user: Awaited<ReturnType<typeof start>>) {
  await user.click(screen.getByRole("button", { name: "End interview" }));
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "End interview" }));
  await screen.findByText("Nice job");
}
async function openPast(result: object) {
  const user = userEvent.setup();
  a.getMyInterviewSessions.mockResolvedValue([{ ...detail(), id: "p1", status: "completed", score: 6, answeredCount: 2, remainingMs: 0, canContinue: false }]);
  a.getMyInterviewDetail.mockResolvedValue(result);
  render(<MockInterviewApp />);
  await user.click(screen.getByRole("tab", { name: "Report" }));
  await user.click(await screen.findByRole("button", { name: /Engineer/ }));
  await screen.findByText("Nice job");
}

it("after ending, lists the scored answers below the next steps and keeps the rest of the report", async () => {
  a.endInterviewEarly.mockResolvedValue({ success: true, feedback, detail: detail() });
  await end(await start());
  const { heading, items } = list();
  expect(items.map((li) => li.textContent)).toEqual(SCORED);
  const again = screen.getByRole("button", { name: "Start another interview" });
  expect(again.compareDocumentPosition(heading) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expect(screen.getByText("6/10")).toBeVisible();
  expect(screen.getByText("Clear")).toBeVisible();
  expect(screen.getByText("Depth")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Interview feedback" })).toHaveFocus();
  expect(a.getMyInterviewDetail).not.toHaveBeenCalled();
});

it("shows the same list after the last answer", async () => {
  a.submitInterviewAnswer.mockResolvedValue({ success: true, done: true, feedback, detail: detail() });
  const user = await start();
  await user.type(screen.getByLabelText("Your answer"), "Async");
  await user.click(screen.getByRole("button", { name: "Submit answer" }));
  await screen.findByText("Nice job");
  expect(list().items.map((li) => li.textContent)).toEqual(SCORED);
});

it.each([
  ["scores are switched off", { detail: detail({ scores: undefined }) }],
  ["the server sends no detail", {}],
])("shows the report without a transcript when %s", async (_name, over) => {
  a.endInterviewEarly.mockResolvedValue({ success: true, feedback, ...over });
  await end(await start());
  expect(screen.queryByText("Transcript")).toBeNull();
  expect(screen.getByRole("button", { name: "Start another interview" })).toBeVisible();
});

it("shows scores and tips in a past interview", async () => {
  await openPast(detail());
  expect(list().items.map((li) => li.textContent)).toEqual(SCORED);
});

it("a past interview says nothing new when scores are switched off", async () => {
  await openPast(detail({ scores: undefined, turns: [{ question: "Why Node?", answer: "Async" }] }));
  expect(list().items.map((li) => li.textContent)).toEqual(["Question 1: Why Node?Your answer: Async"]);
});

it("practice shows the best score", async () => {
  const practice = detail({ mode: "practice", turns: [{ question: "Why Node?", answer: "Async", bestScore: 7, score: 7 }] });
  await openPast(practice);
  expect(list().items[0].textContent).toMatch(/Best: 7 \/ 10$/);
});

it("practice with rounds switched off shows the stored score", async () => {
  mockFlags.interview.roundsPractice = false;
  await openPast(detail({ mode: "practice", turns: [{ question: "Why Node?", answer: "Async", bestScore: 7, score: 7 }] }));
  expect(list().items[0].textContent).toMatch(/Score: 7\/10$/);
});
