import React from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

const mockPush = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("../../interview-actions", () => ({
  submitInterviewAnswer: jest.fn(),
  retryInterviewAnswer: jest.fn(),
  endInterviewEarly: jest.fn(),
  finishPastInterview: jest.fn(),
  closePastInterview: jest.fn(),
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
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => <a href="/topics">Topics</a> }));
jest.mock("../../components/AudioRecorder", () => ({ __esModule: true, default: () => null }));
const mockFlags = { interview: { enabled: true, roundsPractice: true, finishRecovery: true } };
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => mockFlags }));

import * as actions from "../../interview-actions";
import type { InterviewFailure } from "@/types/interview";
import {
  MESSAGES,
  questionBudget,
  questionFailed,
  questionLimit,
  retryLimit,
  scoringFailed,
  scoringLimit,
} from "@/lib/interview/messages";
import MockInterviewPage from "../MockInterviewApp";

const a = actions as unknown as Record<string, jest.Mock>;
const fetchMock = jest.fn();
const report = { summary: "Nice job", strengths: [], improvements: [], score: 8 };
const answerFb = { score: 6, right: ["Good"], missing: ["More"], strong: ["Also"] };
const fail = (code: InterviewFailure["code"], error: string, over: Partial<InterviewFailure> = {}) => ({ success: false, code, error, ...over });
const START = new Date("2026-05-01T10:00:00Z").getTime();
const past = (over = {}) => ({
  id: "old", role: "Backend", difficulty: "easy", durationMinutes: 30, status: "in_progress", answeredCount: 2,
  createdAt: "2025-01-01T00:00:00Z", round: "technical", mode: "real",
  remainingMs: 0, canContinue: true, ...over,
});
const pastDetail = (over = {}) => ({
  id: "old", role: "Backend", difficulty: "easy", durationMinutes: 30, createdAt: "2025-01-01T00:00:00Z",
  round: "technical", mode: "real", feedback: { summary: "Old report", strengths: [], improvements: [], score: 7 },
  turns: [{ question: "Why Node?", answer: "Async" }], ...over,
});

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers({ now: START });
  mockFlags.interview.finishRecovery = true;
  Element.prototype.scrollTo = jest.fn();
  global.fetch = fetchMock as unknown as typeof fetch;
  a.getMyInterviewSessions.mockResolvedValue([]);
  a.getLearningInsights.mockResolvedValue(null);
});
afterEach(() => jest.useRealTimers());

async function start(mode: "real" | "practice" = "real") {
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/interview/start"
      ? { ok: true, json: async () => ({ sessionId: "s1", question: "Q one", startedAt: new Date().toISOString(), durationMinutes: 30, mode, round: "technical", adaptive: false }) }
      : { ok: false, json: async () => null }
  );
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  render(<MockInterviewPage />);
  await user.upload(screen.getByLabelText(/resume/i), new File(["x"], "cv.pdf", { type: "application/pdf" }));
  await user.type(screen.getByLabelText("Target role"), "Engineer");
  await user.click(screen.getByRole("button", { name: /^Start technical/ }));
  await screen.findByText("Q one");
  return user;
}
type User = Awaited<ReturnType<typeof start>>;
const box = () => screen.getByLabelText("Your answer");
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const noButton = (name: string | RegExp) => expect(screen.queryByRole("button", { name })).toBeNull();
// The first status is the message slot; the answer box has its own for the length.
const slot = () => screen.getAllByRole("status")[0];
const settle = () => act(async () => void (await jest.advanceTimersByTimeAsync(0)));
async function click(user: User, name: string | RegExp) {
  await user.click(button(name));
  await settle();
}
async function send(user: User, text = "my answer") {
  await user.type(box(), text);
  await click(user, "Submit answer");
}
async function end(user: User) {
  await user.click(button("End interview"));
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "End interview" }));
  await settle();
}
const timeOut = () => act(async () => void (await jest.advanceTimersByTimeAsync(30 * 60_000)));
const deferred = () => {
  let resolve!: (v: unknown) => void;
  return { promise: new Promise((r) => (resolve = r)), resolve: (v: unknown) => act(async () => resolve(v)) };
};
const reportShown = async () => {
  expect(await screen.findByText("Nice job")).toBeVisible();
  expect(screen.getByRole("heading", { name: "Interview feedback" })).toHaveFocus();
};

describe("after an answer", () => {
  it("names the question the answer is for", async () => {
    a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Q two" });
    const user = await start();
    await send(user, "one");
    await screen.findByText("Q two");
    expect(box()).toHaveFocus();
    await send(user, "two");
    expect(a.submitInterviewAnswer.mock.calls).toEqual([
      ["s1", { text: "one", turnIndex: 0 }],
      ["s1", { text: "two", turnIndex: 1 }],
    ]);
  });

  it("daily limit: replaces the form, and gives feedback after a confirmation", async () => {
    a.submitInterviewAnswer.mockResolvedValue(fail("AI_LIMIT_REACHED", questionLimit(), { stage: "question", answerSaved: true, answeredCount: 3 }));
    a.endInterviewEarly.mockResolvedValue({ success: true, feedback: report });
    const user = await start();
    await send(user);
    expect(slot()).toHaveTextContent(questionLimit());
    expect(slot()).toHaveFocus();
    expect(screen.queryByLabelText("Your answer")).toBeNull();
    // No question is open, so none is named as the current one.
    expect(screen.getByText("1 answered")).toBeInTheDocument();
    expect(within(screen.getByRole("log")).getByText("my answer")).toBeInTheDocument();
    await user.click(button("Get feedback on your 3 answers"));
    expect(a.endInterviewEarly).not.toHaveBeenCalled();
    await user.click(button("Cancel"));
    expect(button("Get feedback on your 3 answers")).toHaveFocus();
    await user.click(button("Get feedback on your 3 answers"));
    expect(screen.getByRole("alertdialog", { name: MESSAGES.confirmFinish })).toBeInTheDocument();
    await user.click(button("Get feedback"));
    await reportShown();
  });

  it("monthly cap: offers only the way back, and the list is read again", async () => {
    const text = questionBudget(1, new Date("2026-06-01T00:00:00Z"));
    a.submitInterviewAnswer.mockResolvedValue(fail("AI_BUDGET_REACHED", text, { stage: "question", answerSaved: true, answeredCount: 1 }));
    const user = await start();
    await send(user);
    expect(slot()).toHaveTextContent(text);
    noButton(/Get feedback/);
    noButton("Try again");
    const reads = a.getMyInterviewSessions.mock.calls.length;
    await user.click(button("Back to setup"));
    expect(button(/^Start technical/)).toBeInTheDocument();
    expect(a.getMyInterviewSessions.mock.calls.length).toBeGreaterThan(reads);
  });

  it("question failed: Try again sends the same text and index until the question arrives", async () => {
    a.submitInterviewAnswer
      .mockResolvedValueOnce(fail("QUESTION_FAILED", questionFailed(), { stage: "question", answerSaved: true, answeredCount: 1 }))
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce({ success: true, done: false, question: "Q two" });
    const user = await start();
    await send(user);
    await click(user, "Try again");
    // The box is gone, so the text must not say that the answer is still in it.
    expect(slot()).toHaveTextContent(questionFailed());
    await click(user, "Try again");
    await screen.findByText("Q two");
    for (const call of a.submitInterviewAnswer.mock.calls) expect(call).toEqual(["s1", { text: "my answer", turnIndex: 0 }]);
    expect(box()).toHaveValue("");
    expect(box()).toHaveFocus();
    expect(screen.getAllByText("my answer")).toHaveLength(1);
  });

  it.each([
    ["MOVED_ON", MESSAGES.movedOn],
    ["ANSWER_BLOCKED_BY_SCORING", MESSAGES.answerBlocked],
    ["ANSWER_NOT_SAVED", MESSAGES.sendFailed],
  ] as const)("%s keeps the text and the form", async (code, text) => {
    a.submitInterviewAnswer.mockResolvedValue(fail(code, text));
    const user = await start();
    await send(user);
    expect(slot()).toHaveTextContent(text);
    expect(box()).toHaveValue("my answer");
    expect(box()).toHaveFocus();
    expect(within(screen.getByRole("log")).queryByText("my answer")).toBeNull();
  });

  it("already finished: keeps the text, switches sending off and opens the report beside it", async () => {
    a.submitInterviewAnswer.mockResolvedValue(fail("ALREADY_FINISHED", MESSAGES.alreadyFinished));
    a.getMyInterviewDetail.mockResolvedValue(pastDetail({ id: "s1" }));
    const user = await start();
    await send(user);
    expect(slot()).toHaveFocus();
    expect(button("Submit answer")).toHaveAttribute("aria-disabled", "true");
    await user.type(box(), "{Control>}{Enter}{/Control}");
    expect(a.submitInterviewAnswer).toHaveBeenCalledTimes(1);
    // Nothing is running any more: no question on leaving, no automatic end.
    await timeOut();
    expect(a.endInterviewEarly).not.toHaveBeenCalled();
    await user.click(button("Open report"));
    expect(await screen.findByText("Old report")).toBeVisible();
    await user.click(screen.getByRole("tab", { name: "Interview" }));
    expect(box()).toHaveValue("my answer");
    // The user can always go on to a new interview.
    await user.click(button("Back to setup"));
    expect(screen.queryByRole("log")).toBeNull();
    expect(screen.getByRole("button", { name: /start/i })).toBeVisible();
  });
});

describe("finishing", () => {
  it("shows the pending text, ignores repeated ends, and keeps the form after a failure", async () => {
    const first = deferred();
    a.endInterviewEarly.mockReturnValueOnce(first.promise).mockResolvedValueOnce({ success: true, feedback: report });
    const user = await start();
    await user.type(box(), "draft");
    await end(user);
    expect(slot()).toHaveTextContent(MESSAGES.preparing);
    expect(slot()).toHaveFocus();
    await user.click(button("End interview"));
    await user.type(box(), "{Control>}{Enter}{/Control}");
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(a.submitInterviewAnswer).not.toHaveBeenCalled();
    await first.resolve(fail("SCORING_FAILED", scoringFailed(2), { stage: "scoring", answeredCount: 2 }));
    expect(slot()).toHaveTextContent(scoringFailed(2));
    expect(box()).toHaveValue("draft");
    noButton("Back to setup");
    await click(user, "Try again");
    await reportShown();
    expect(a.endInterviewEarly).toHaveBeenCalledTimes(2);
    expect(screen.getAllByText("Nice job")).toHaveLength(1);
  });

  it("daily limit for scoring keeps the form without Try again", async () => {
    a.endInterviewEarly.mockResolvedValue(fail("AI_LIMIT_REACHED", scoringLimit(2), { stage: "scoring", answeredCount: 2 }));
    const user = await start();
    await end(user);
    expect(slot()).toHaveTextContent(scoringLimit(2));
    expect(box()).toBeInTheDocument();
    noButton("Try again");
  });

  it("prepared elsewhere: Try again opens the stored report", async () => {
    a.endInterviewEarly
      .mockResolvedValueOnce(fail("SCORING_IN_PROGRESS", MESSAGES.scoringInProgress, { stage: "scoring" }))
      .mockResolvedValueOnce({ success: true, feedback: report });
    const user = await start();
    await end(user);
    expect(slot()).toHaveTextContent(MESSAGES.scoringInProgress);
    expect(screen.queryByLabelText("Your answer")).toBeNull();
    await click(user, "Try again");
    await reportShown();
  });

  it("time up with a failure: no form, no End button, and a way back", async () => {
    a.endInterviewEarly.mockRejectedValue(new Error("offline"));
    const user = await start();
    await timeOut();
    expect(a.endInterviewEarly).toHaveBeenCalledTimes(1);
    expect(slot()).toHaveTextContent(`Time's up${scoringFailed()}`);
    expect(screen.queryByLabelText("Your answer")).toBeNull();
    noButton("End interview");
    expect(screen.getByRole("timer").className).not.toContain("animate-pulse");
    await click(user, "Try again");
    expect(a.endInterviewEarly).toHaveBeenCalledTimes(2);
    await user.click(button("Back to setup"));
    expect(button(/^Start technical/)).toBeInTheDocument();
  });

  it("time ending during a send waits for the reply and does not end a finished interview", async () => {
    const reply = deferred();
    a.submitInterviewAnswer.mockReturnValue(reply.promise);
    const user = await start();
    await send(user);
    await timeOut();
    expect(a.endInterviewEarly).not.toHaveBeenCalled();
    await reply.resolve({ success: true, done: true, feedback: report });
    await reportShown();
    expect(a.endInterviewEarly).not.toHaveBeenCalled();
  });

  it("time ending during a send ends the interview after any other reply, once", async () => {
    const reply = deferred();
    a.submitInterviewAnswer.mockReturnValue(reply.promise);
    a.endInterviewEarly.mockResolvedValue({ success: true, feedback: report });
    const user = await start();
    await send(user);
    await timeOut();
    await reply.resolve({ success: true, done: false, question: "Q two" });
    await reportShown();
    expect(a.endInterviewEarly).toHaveBeenCalledTimes(1);
    expect(a.endInterviewEarly).toHaveBeenCalledWith("s1");
  });

  it("does not score a second time when the reply already was a failed scoring", async () => {
    const reply = deferred();
    a.submitInterviewAnswer.mockReturnValue(reply.promise);
    const user = await start();
    await send(user);
    await timeOut();
    await reply.resolve(fail("SCORING_FAILED", scoringFailed(1), { stage: "scoring", answerSaved: true, answeredCount: 1 }));
    expect(a.endInterviewEarly).not.toHaveBeenCalled();
    expect(slot()).toHaveTextContent(scoringFailed(1));
    expect(within(screen.getByRole("log")).getByText("my answer")).toBeInTheDocument();
    expect(button("Try again")).toBeInTheDocument();
  });

  it("shows the note only for an excluded report", async () => {
    a.endInterviewEarly.mockResolvedValue({ success: true, feedback: report, excludedFromVerdict: true });
    const user = await start();
    await end(user);
    await reportShown();
    expect(screen.getByText(MESSAGES.notCounted)).toBeInTheDocument();
  });
});

describe("practice", () => {
  async function toPanel() {
    a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Q two", feedback: answerFb });
    const user = await start("practice");
    await send(user, "first try");
    await screen.findByRole("region", { name: "Feedback on this answer" });
    return user;
  }

  it.each([
    ["a limit", () => a.retryInterviewAnswer.mockResolvedValue(fail("AI_LIMIT_REACHED", retryLimit(), { stage: "retry" })), retryLimit()],
    ["another tab", () => a.retryInterviewAnswer.mockResolvedValue(fail("MOVED_ON", MESSAGES.movedOn)), MESSAGES.movedOn],
    ["a lost connection", () => a.retryInterviewAnswer.mockRejectedValue(new Error("x")), MESSAGES.sendFailed],
    ["no feedback", () => a.retryInterviewAnswer.mockResolvedValue({ success: true, feedback: null, bestScore: 6 }), "Feedback unavailable for this attempt. Your earlier result is kept."],
  ])("a retry refused by %s stays in the box; Back restores the feedback", async (_n, mock, text) => {
    const user = await toPanel();
    mock();
    await user.click(button("Retry this question"));
    await send(user, "second try");
    expect(slot()).toHaveTextContent(text);
    expect(box()).toHaveValue("second try");
    expect(box()).toHaveFocus();
    expect(a.retryInterviewAnswer).toHaveBeenCalledWith("s1", { text: "second try", turnIndex: 0 });
    await user.click(button("Back to feedback"));
    expect(screen.getByText("6 / 10")).toBeInTheDocument();
    expect(slot()).toBeEmptyDOMElement();
  });

  it("End with the panel open: buttons wait, then work again after a failure", async () => {
    const reply = deferred();
    a.endInterviewEarly.mockReturnValue(reply.promise);
    const user = await toPanel();
    await end(user);
    expect(button("Next question")).toHaveAttribute("aria-disabled", "true");
    await user.click(button("Next question"));
    expect(screen.queryByText("Q two")).toBeNull();
    await reply.resolve(fail("SCORING_FAILED", scoringFailed(1), { stage: "scoring", answeredCount: 1 }));
    await user.click(button("Next question"));
    expect(screen.getByText("Q two")).toBeInTheDocument();
  });

  it("time up with the panel open keeps the feedback without its buttons", async () => {
    a.endInterviewEarly.mockResolvedValue(fail("SCORING_FAILED", scoringFailed(1), { stage: "scoring", answeredCount: 1 }));
    await toPanel();
    await timeOut();
    expect(screen.getByRole("region", { name: "Feedback on this answer" })).toBeInTheDocument();
    noButton("Next question");
    noButton("Retry this question");
    expect(screen.queryByText("Q two")).toBeNull();
    expect(button("Try again")).toBeInTheDocument();
  });
});

describe("Report tab", () => {
  it("finishes an old interview, shows its report with the note, and Back returns to the row", async () => {
    a.getMyInterviewSessions.mockResolvedValue([past()]);
    a.finishPastInterview.mockResolvedValue({ success: true, detail: pastDetail({ excludedFromVerdict: true }) });
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    fetchMock.mockResolvedValue({ ok: false, json: async () => null });
    render(<MockInterviewPage />);
    await user.click(screen.getByRole("tab", { name: "Report" }));
    await user.click(await screen.findByRole("button", { name: "Get feedback on your 2 answers" }));
    expect(await screen.findByText("Old report")).toBeVisible();
    expect(screen.getByRole("heading", { name: "Backend" })).toHaveFocus();
    expect(screen.getByText(MESSAGES.notCounted)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /download pdf/i })).toHaveAttribute("href", "/reports/interview/old");
    await user.click(button("Back"));
    expect(button(/Backend.*7\/10/)).toHaveFocus();
  });

  it("only updates the row when the user has left the tab", async () => {
    const reply = deferred();
    a.getMyInterviewSessions.mockResolvedValue([past()]);
    a.finishPastInterview.mockReturnValue(reply.promise);
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    fetchMock.mockResolvedValue({ ok: false, json: async () => null });
    render(<MockInterviewPage />);
    await user.click(screen.getByRole("tab", { name: "Report" }));
    await user.click(await screen.findByRole("button", { name: /Get feedback/ }));
    await user.click(screen.getByRole("tab", { name: "Interview" }));
    await reply.resolve({ success: true, detail: pastDetail() });
    await user.click(screen.getByRole("tab", { name: "Report" }));
    expect(screen.queryByText("Old report")).toBeNull();
    expect(button(/Backend.*7\/10/)).toBeInTheDocument();
  });

  it("a report opened during a live interview does not end it", async () => {
    a.getMyInterviewSessions.mockResolvedValue([past({ status: "completed", score: 7 }), past({ id: "s1", role: "Live" })]);
    a.getMyInterviewDetail.mockResolvedValue(pastDetail());
    const user = await start();
    await user.type(box(), "draft");
    await user.click(screen.getByRole("tab", { name: "Report" }));
    expect(screen.getByText("In progress")).toBeInTheDocument();
    noButton(/Get feedback/);
    await user.click(button(/Backend/));
    await screen.findByText("Old report");
    await user.click(button("Back"));
    await user.click(screen.getByRole("tab", { name: "Interview" }));
    expect(box()).toHaveValue("draft");
    expect(screen.getByRole("timer")).toBeInTheDocument();
  });

  it("flag off: the row has no button, the live page still offers feedback", async () => {
    mockFlags.interview.finishRecovery = false;
    a.getMyInterviewSessions.mockResolvedValue([past()]);
    a.submitInterviewAnswer.mockResolvedValue(fail("AI_LIMIT_REACHED", questionLimit(), { stage: "question", answerSaved: true, answeredCount: 1 }));
    const user = await start();
    await send(user);
    expect(button("Get feedback on your 1 answer")).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Report" }));
    expect(screen.getByText("In progress")).toBeInTheDocument();
    noButton(/Get feedback/);
  });
});

describe("leaving", () => {
  const asks = async (user: User) => {
    mockPush.mockClear();
    await user.click(screen.getByRole("link", { name: "Topics" }));
    return screen.queryByRole("dialog", { name: MESSAGES.leaveTitle });
  };

  beforeEach(() => {
    window.history.pushState({}, "", "/mock-interview");
    // jsdom cannot navigate; a link that was let through ends here.
    window.addEventListener("click", stop);
  });
  afterEach(() => window.removeEventListener("click", stop));
  const stop = (e: Event) => {
    if ((e.target as Element).closest?.("a")) e.preventDefault();
  };

  it("asks during the interview, keeps the text on Stay, and not after time is up", async () => {
    a.endInterviewEarly.mockResolvedValue(fail("SCORING_FAILED", scoringFailed(1), { stage: "scoring", answeredCount: 1 }));
    const user = await start();
    await user.type(box(), "draft");
    expect(await asks(user)).not.toBeNull();
    await user.click(button("Stay"));
    expect(box()).toHaveValue("draft");
    await timeOut();
    expect(await asks(user)).toBeNull();
  });

  it("closes the question and shows the report when the interview finishes meanwhile", async () => {
    a.endInterviewEarly.mockResolvedValue({ success: true, feedback: report });
    const user = await start();
    expect(await asks(user)).not.toBeNull();
    await timeOut();
    await reportShown();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(await asks(user)).toBeNull();
  });
});

it("reads the list on start and when the Report tab opens", async () => {
  const user = await start();
  await waitFor(() => expect(a.getMyInterviewSessions).toHaveBeenCalledTimes(2));
  await user.click(screen.getByRole("tab", { name: "Report" }));
  expect(a.getMyInterviewSessions).toHaveBeenCalledTimes(3);
});
