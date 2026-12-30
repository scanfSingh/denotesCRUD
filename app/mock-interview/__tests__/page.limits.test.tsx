import React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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
  useFeatureFlags: () => ({ interview: { enabled: true, roundsPractice: true } }),
}));

import * as actions from "../../interview-actions";
import MockInterviewApp from "../MockInterviewApp";

const list = (actions as unknown as Record<string, jest.Mock>).getMyInterviewSessions;
const startReply = jest.fn();
let savedCv = true;

const NO_CV = "Upload your resume (PDF or DOCX) to get started";
const past = (role: string, over = {}) => ({
  id: role || "blank", role, roleGiven: true, difficulty: "easy", durationMinutes: 30, status: "completed", answeredCount: 1,
  score: 5, createdAt: "2026-01-01T00:00:00Z", round: "technical", mode: "real", remainingMs: 0, canContinue: false, ...over,
});
const started = () => ({
  ok: true,
  json: async () => ({ sessionId: "s1", question: "First question", startedAt: new Date().toISOString(), durationMinutes: 30 }),
});
const field = () => screen.getByLabelText("Target role");
const file = () => screen.getByLabelText(/^Resume/);
const startButton = () => screen.getByRole("button", { name: /^Start / });
const alerts = () => screen.queryAllByRole("alert").map((a) => a.textContent);
const sent = () => startReply.mock.calls.map(([body]) => (body as FormData).get("role"));

/** The first list arrives when `resolve` or `reject` is called. */
function holdList() {
  let resolve!: (rows: unknown[]) => void;
  let reject!: (e: Error) => void;
  list.mockReturnValueOnce(new Promise((a, b) => { resolve = a; reject = b; }));
  return {
    resolve: (rows: unknown[]) => act(async () => resolve(rows)),
    reject: () => act(async () => reject(new Error("down"))),
  };
}
async function open() {
  const user = userEvent.setup();
  render(<MockInterviewApp />);
  if (savedCv) await screen.findByText("saved.pdf");
  return user;
}

beforeEach(() => {
  jest.resetAllMocks();
  savedCv = true;
  Element.prototype.scrollTo = jest.fn();
  startReply.mockImplementation(async () => started());
  global.fetch = jest.fn(async (url: string, init?: { body: FormData }) => {
    if (url === "/api/interview/start") return startReply(init?.body);
    return savedCv
      ? { ok: true, json: async () => ({ resumeFileName: "saved.pdf", updatedAt: "2026-01-01T00:00:00Z" }) }
      : { ok: false, json: async () => null };
  }) as unknown as typeof fetch;
  list.mockResolvedValue([]);
  (actions.getLearningInsights as jest.Mock).mockResolvedValue(null);
});

const ROLE_MESSAGE = "Use 100 characters or fewer for the target role.";
const SKILLS_MESSAGE = "Use 600 characters or fewer for skills.";
const skills = () => screen.getByLabelText("Skills to focus on");
const fill = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const chars = (n: number) => "a".repeat(n);

it("shows each message under its field, keeps the input, sends nothing and focuses the first", async () => {
  const user = await open();
  expect(field()).not.toHaveAttribute("maxlength");
  expect(skills()).not.toHaveAttribute("maxlength");
  fill(field(), chars(101));
  fill(skills(), chars(601));
  await user.click(startButton());
  expect(alerts()).toEqual([ROLE_MESSAGE, SKILLS_MESSAGE]);
  expect(field()).toHaveFocus();
  expect(field()).toHaveValue(chars(101));
  expect(skills()).toHaveValue(chars(601));
  expect(skills()).toHaveAttribute("aria-invalid", "true");
  expect(skills()).toHaveAccessibleDescription(SKILLS_MESSAGE);
  expect(startReply).not.toHaveBeenCalled();

  fill(field(), "Engineer");
  expect(alerts()).toEqual([SKILLS_MESSAGE]);
  await user.click(startButton());
  expect(skills()).toHaveFocus();
  fill(skills(), "Node.js");
  expect(alerts()).toEqual([]);
  expect(screen.getByText(/^Comma-separated\./)).toBeInTheDocument();
});

it("keeps a chosen file, and accepts values of exactly the limit", async () => {
  savedCv = false;
  const user = await open();
  const cv = new File(["x"], "cv.pdf", { type: "application/pdf" });
  await user.upload(file(), cv);
  fill(field(), chars(101));
  await user.click(startButton());
  expect(screen.getByText("cv.pdf")).toBeInTheDocument();
  fill(field(), ` ${chars(100)} `);
  fill(skills(), ` ${chars(600)} `);
  await user.click(startButton());
  await screen.findByText("First question");
  expect(sent()).toEqual([chars(100)]);
});

it.each([
  ["ROLE_TOO_LONG", ROLE_MESSAGE, field],
  ["SKILLS_TOO_LONG", SKILLS_MESSAGE, skills],
])("shows a server refusal %s under its field only", async (code, message, target) => {
  startReply.mockResolvedValue({ ok: false, json: async () => ({ error: message, code }) });
  const user = await open();
  fill(field(), "Engineer");
  await user.click(startButton());
  await waitFor(() => expect(target()).toHaveFocus());
  expect(alerts()).toEqual([message]);
  expect(target()).toHaveAccessibleDescription(message);
});

it("does not suggest a stored role over the limit, but the next one that fits", async () => {
  list.mockResolvedValue([past(chars(300), { id: "long" }), past("Backend", { id: "short" })]);
  await open();
  await waitFor(() => expect(field()).toHaveValue("Backend"));
});
