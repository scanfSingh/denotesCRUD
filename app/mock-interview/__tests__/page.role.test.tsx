import React from "react";
import { act, render, screen, waitFor } from "@testing-library/react";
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

const REQUIRED = "Enter a target role to start your interview.";
const NO_CV = "Upload your resume (PDF or DOCX) to get started";
const HINT = "From an earlier interview. You can change it.";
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
afterEach(() => window.history.pushState({}, "", "/"));

describe("starting without a role", () => {
  it.each([
    ["a click", "", (user: ReturnType<typeof userEvent.setup>) => user.click(startButton())],
    ["Enter", "   ", (user: ReturnType<typeof userEvent.setup>) => user.type(field(), "{Enter}")],
  ])("is refused under the field by %s, until the user types", async (_name, typed, submit) => {
    const user = await open();
    expect(field()).toHaveAttribute("aria-required", "true");
    if (typed) await user.type(field(), typed);
    await submit(user);
    expect(alerts()).toEqual([REQUIRED]);
    await waitFor(() => expect(field()).toHaveFocus());
    expect(field()).toHaveAttribute("aria-invalid", "true");
    expect(field()).toHaveAccessibleDescription(REQUIRED);
    expect(startReply).not.toHaveBeenCalled();

    await user.type(field(), "B");
    expect(alerts()).toEqual([]);
    expect(field()).not.toHaveAttribute("aria-invalid");
    expect(field()).not.toHaveAttribute("aria-describedby");
  });

  it("shows both messages when the CV is missing too, focuses the file and keeps the rest", async () => {
    savedCv = false;
    const user = await open();
    await user.type(screen.getByLabelText("Skills to focus on"), "Go");
    await user.click(screen.getByRole("radio", { name: /HR round/i }));
    await user.click(screen.getByRole("button", { name: /^hard/i }));
    await user.click(screen.getByRole("button", { name: /^60 min/ }));
    await user.click(startButton());
    expect(alerts()).toEqual([NO_CV, REQUIRED]);
    await waitFor(() => expect(file()).toHaveFocus());
    expect(file()).toHaveAttribute("aria-invalid", "true");
    expect(file()).toHaveAccessibleDescription(NO_CV);
    expect(screen.getByLabelText("Skills to focus on")).toHaveValue("Go");
    expect(screen.getByRole("radio", { name: /HR round/i })).toBeChecked();
    expect(screen.getByRole("button", { name: /^hard/i })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^60 min/ })).toHaveAttribute("aria-pressed", "true");

    await user.type(field(), "Dev");
    expect(alerts()).toEqual([NO_CV]);
    expect(startReply).not.toHaveBeenCalled();
  });

  it("keeps a chosen file, and then sends the role without spaces around it", async () => {
    savedCv = false;
    const user = await open();
    await user.upload(file(), new File(["x"], "new.pdf", { type: "application/pdf" }));
    await user.click(startButton());
    expect(alerts()).toEqual([REQUIRED]);
    expect(screen.getByText("new.pdf")).toBeVisible();
    await user.type(field(), "  Backend  ");
    await user.click(startButton());
    await screen.findByText("First question");
    expect(sent()).toEqual(["Backend"]);
    expect((startReply.mock.calls[0][0] as FormData).get("resume")).toHaveProperty("name", "new.pdf");
  });

  it("shows the server's refusal under the field, and any other error above the button", async () => {
    const user = await open();
    await user.type(field(), "Dev");
    startReply.mockResolvedValueOnce({ ok: false, json: async () => ({ error: REQUIRED, code: "ROLE_REQUIRED" }) });
    await user.click(startButton());
    await waitFor(() => expect(field()).toHaveFocus());
    expect(alerts()).toEqual([REQUIRED]);
    expect(field()).toHaveAccessibleDescription(REQUIRED);

    startReply.mockResolvedValueOnce({ ok: false, json: async () => ({ error: "Busy", code: "OTHER" }) });
    await user.click(startButton());
    expect(await screen.findByText("Busy")).toBeVisible();
    expect(alerts()).toEqual(["Busy"]);
    expect(field()).not.toHaveAttribute("aria-invalid");
  });
});

describe("the suggested role", () => {
  it("is the newest given one, and one click starts with it", async () => {
    list.mockResolvedValue([past("Software Engineer", { roleGiven: false }), past("Data Engineer"), past("Older")]);
    const user = await open();
    await waitFor(() => expect(field()).toHaveValue("Data Engineer"));
    expect(field()).toHaveAccessibleDescription(HINT);
    await user.click(startButton());
    await screen.findByText("First question");
    expect(sent()).toEqual(["Data Engineer"]);
  });

  it("loses its hint when edited, and does not come back when cleared", async () => {
    list.mockResolvedValue([past("Data Engineer")]);
    const user = await open();
    await screen.findByText(HINT);
    await user.clear(field());
    expect(screen.queryByText(HINT)).toBeNull();
    await user.click(screen.getByRole("tab", { name: "Report" }));
    await waitFor(() => expect(list).toHaveBeenCalledTimes(2));
    await user.click(screen.getByRole("tab", { name: "Interview" }));
    expect(field()).toHaveValue("");
  });

  it("gives way to the role in the link", async () => {
    window.history.pushState({}, "", "/mock-interview?role=Designer");
    const held = holdList();
    await open();
    await held.resolve([past("Data Engineer")]);
    expect(field()).toHaveValue("Designer");
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it.each([["typed text", false, "Nurse"], ["a cleared field", true, ""]])("arriving late leaves %s alone", async (_name, clear, value) => {
    const held = holdList();
    const user = await open();
    await user.type(field(), "Nurse");
    if (clear) await user.clear(field());
    await held.resolve([past("Data Engineer")]);
    expect(field()).toHaveValue(value);
    expect(screen.queryByText(HINT)).toBeNull();
  });

  it("arriving late fills an untouched field, replaces its error and selects the text", async () => {
    const held = holdList();
    const user = await open();
    await user.click(startButton());
    await waitFor(() => expect(field()).toHaveFocus());
    await held.resolve([past("Data Engineer")]);
    expect(alerts()).toEqual([]);
    expect(field()).toHaveAccessibleDescription(HINT);
    await user.keyboard("Nurse");
    expect(field()).toHaveValue("Nurse");
  });

  it("never comes from a later list", async () => {
    const user = await open();
    list.mockResolvedValue([past("Data Engineer")]);
    await user.click(screen.getByRole("tab", { name: "Report" }));
    await screen.findByText("Data Engineer");
    await user.click(screen.getByRole("tab", { name: "Interview" }));
    expect(field()).toHaveValue("");
  });

  it.each([
    ["the list is empty", []],
    ["no role is usable", [past("Software Engineer", { roleGiven: false }), past("Dev", { roleGiven: undefined })]],
    ["the list fails", null],
  ])("is absent without an error when %s", async (_name, rows) => {
    const held = holdList();
    await open();
    await (rows ? held.resolve(rows) : held.reject());
    expect(field()).toHaveValue("");
    expect(field()).not.toHaveAttribute("aria-describedby");
    expect(alerts()).toEqual([]);
  });
});
