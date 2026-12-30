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
jest.mock("../../interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn(async () => null), getMyRevisionTip: jest.fn() }));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("../../components/AudioRecorder", () => ({ __esModule: true, default: () => null }));
const ON = { enabled: true, roundsPractice: true, progressTracking: true, jobReadyVerdict: true };
const mockFlags = { interview: { ...ON } };
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => mockFlags }));

import * as actions from "../../interview-actions";
import { MIN_ANSWERS_FOR_VERDICT } from "@/lib/interview/jobReadyVerdict";
import { MESSAGES } from "@/lib/interview/messages";
import MockInterviewApp from "../MockInterviewApp";

const a = actions as unknown as Record<string, jest.Mock>;
const REAL = `An interview needs at least ${MIN_ANSWERS_FOR_VERDICT} answers to count towards Job ready.`;
const PRACTICE = "Practice interviews don't count towards Job ready.";
const feedback = { summary: "Nice job", strengths: [], improvements: [], score: 6 };
const detail = (over = {}) => ({
  id: "s1", role: "Engineer", difficulty: "easy", durationMinutes: 30, createdAt: "2026-05-01T10:00:00Z",
  round: "technical", mode: "real", feedback, scores: "ready", turns: [{ question: "Q1", answer: "A1" }], ...over,
});
/** 7 is not the current constant: the note uses the minimum stored with the interview. */
const short = (answered = 3) => ({ excludedFromVerdict: true, tooFewAnswers: { answered, needed: 7 } });
const note = (answers: string) => `This interview doesn't count towards Job ready. It has ${answers} and needs at least 7.`;
const startButton = () => screen.getByRole("button", { name: /^Start / });

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.interview = { ...ON };
  Element.prototype.scrollTo = jest.fn();
  global.fetch = jest.fn(async (url: string) =>
    url === "/api/interview/start"
      ? { ok: true, json: async () => ({ sessionId: "s1", question: "Q1", startedAt: new Date().toISOString(), durationMinutes: 30, mode: "real", round: "technical", adaptive: false }) }
      : { ok: false, json: async () => null }
  ) as unknown as typeof fetch;
  a.getMyInterviewSessions.mockResolvedValue([]);
  a.getLearningInsights.mockResolvedValue(null);
});

describe("before the start", () => {
  it("follows the chosen mode in the same element, which describes the start button", async () => {
    const user = userEvent.setup();
    render(<MockInterviewApp />);
    const line = screen.getByText(PRACTICE);
    expect(line).toHaveAttribute("role", "status");
    expect(startButton()).toHaveAccessibleDescription(PRACTICE);
    expect(line.compareDocumentPosition(startButton()) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    await user.click(screen.getByRole("radio", { name: /real interview/i }));
    expect(line).toHaveTextContent(REAL);
    expect(startButton()).toHaveAccessibleDescription(REAL);
    await user.click(screen.getByRole("radio", { name: /practice/i }));
    expect(line).toHaveTextContent(PRACTICE);
  });

  it("states the rule for a real interview while rounds are switched off", () => {
    mockFlags.interview.roundsPractice = false;
    render(<MockInterviewApp />);
    expect(startButton()).toHaveAccessibleDescription(REAL);
  });

  it.each(["progressTracking", "jobReadyVerdict"] as const)("is absent with %s off", (flag) => {
    mockFlags.interview[flag] = false;
    render(<MockInterviewApp />);
    expect(screen.queryByText(PRACTICE)).toBeNull();
    expect(screen.queryByText(REAL)).toBeNull();
    expect(startButton()).not.toHaveAttribute("aria-describedby");
  });
});

/** Shows a report right after finishing, or as a past interview. */
const ways: [string, (over: Record<string, unknown>) => Promise<void>][] = [
  ["right after finishing", async (over) => {
    const user = userEvent.setup();
    const { excludedFromVerdict } = over;
    a.endInterviewEarly.mockResolvedValue({ success: true, feedback, ...(excludedFromVerdict ? { excludedFromVerdict } : {}), detail: detail(over) });
    render(<MockInterviewApp />);
    await user.upload(screen.getByLabelText(/^Resume/), new File(["x"], "cv.pdf", { type: "application/pdf" }));
    await user.type(screen.getByLabelText("Target role"), "Engineer");
    await user.click(startButton());
    await screen.findByText("Q1");
    await user.click(screen.getByRole("button", { name: "End interview" }));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "End interview" }));
    await screen.findByText("Nice job");
  }],
  ["in a past interview", async (over) => {
    const user = userEvent.setup();
    a.getMyInterviewSessions.mockResolvedValue([{ ...detail(), id: "p1", status: "completed", score: 6, answeredCount: 1, remainingMs: 0, canContinue: false }]);
    a.getMyInterviewDetail.mockResolvedValue(detail(over));
    render(<MockInterviewApp />);
    await user.click(screen.getByRole("tab", { name: "Report" }));
    await user.click(await screen.findByRole("button", { name: /Engineer/ }));
    await screen.findByText("Nice job");
  }],
];

/** The form keeps its own line in the hidden Interview tab, so look only at the open tab. */
const report = () => within(screen.getByRole("tabpanel"));

describe.each(ways)("the report %s", (_name, show) => {
  it.each([[1, "1 answer"], [3, "3 answers"]])("says that %d is too few", async (n, answers) => {
    await show(short(n));
    expect(report().getByText(note(answers))).toBeVisible();
    expect(screen.queryByText(MESSAGES.notCounted)).toBeNull();
  });

  it("keeps the earlier note for an interview left out by the earlier rule", async () => {
    await show({ excludedFromVerdict: true });
    expect(report().getByText(MESSAGES.notCounted)).toBeVisible();
    expect(screen.queryByText(/needs at least 7/)).toBeNull();
  });

  it("has no note for an interview that counts", async () => {
    await show({});
    expect(report().queryByText(/count towards Job ready/)).toBeNull();
  });

  it("has no note about answers with the verdict off", async () => {
    mockFlags.interview.jobReadyVerdict = false;
    await show(short());
    expect(report().queryByText(/count towards Job ready/)).toBeNull();
  });
});
