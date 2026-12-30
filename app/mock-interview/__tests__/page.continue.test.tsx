import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("../../interview-actions", () => ({
  submitInterviewAnswer: jest.fn(),
  retryInterviewAnswer: jest.fn(),
  endInterviewEarly: jest.fn(),
  continueInterview: jest.fn(),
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
import type { InterviewFailure, SavedTurn } from "@/types/interview";
import {
  MESSAGES,
  questionBudget,
  questionFailed,
  questionLimit,
  scoringFailed,
  timeUpForInterview,
} from "@/lib/interview/messages";
import MockInterviewPage from "../MockInterviewApp";

const a = actions as unknown as Record<string, jest.Mock>;
const fetchMock = jest.fn();
const scrollTo = jest.fn();
const scrollIntoView = jest.fn();
const report = { summary: "Nice job", strengths: [], improvements: [], score: 8 };
const MIN = 60_000;
const START = new Date("2026-05-01T10:00:00Z").getTime();
const fail = (code: InterviewFailure["code"], error: string, over: Partial<InterviewFailure> = {}) => ({ success: false, code, error, ...over });
const past = (over = {}) => ({
  id: "old", role: "Backend", difficulty: "easy", durationMinutes: 30, status: "in_progress", answeredCount: 1,
  createdAt: "2026-05-01T09:50:00Z", round: "technical", mode: "real", remainingMs: 20 * MIN, canContinue: true, ...over,
});
const ONE_OPEN: SavedTurn[] = [{ question: "Q one", answer: "A one" }, { question: "Q two" }];
const MISSING: SavedTurn[] = [{ question: "Q one", answer: "A one" }, { question: "Q two", answer: "A two" }];
const opened = (turns = ONE_OPEN, remainingMs = 20 * MIN) => ({ success: true, turns, remainingMs });
const pending = fail("QUESTION_FAILED", MESSAGES.questionPending, { stage: "question", answerSaved: true, answeredCount: 2 });

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers({ now: START });
  mockFlags.interview.finishRecovery = true;
  Element.prototype.scrollTo = scrollTo;
  Element.prototype.scrollIntoView = scrollIntoView;
  global.fetch = fetchMock as unknown as typeof fetch;
  fetchMock.mockImplementation(async (url: string) =>
    url === "/api/interview/start"
      ? { ok: true, json: async () => ({ sessionId: "s1", question: "New one", startedAt: new Date().toISOString(), durationMinutes: 30, mode: "real", round: "technical", resumeSource: "upload", resumeFileName: "cv.pdf" }) }
      : { ok: false, json: async () => null }
  );
  a.getMyInterviewSessions.mockResolvedValue([past()]);
  a.getLearningInsights.mockResolvedValue(null);
});
afterEach(() => jest.useRealTimers());

const button = (name: string | RegExp) => screen.getByRole("button", { name });
const noButton = (name: string | RegExp) => expect(screen.queryByRole("button", { name })).toBeNull();
const box = () => screen.getByLabelText("Your answer");
const noBox = () => expect(screen.queryByLabelText("Your answer")).toBeNull();
const log = () => screen.getByRole("log");
// The first status is the message slot; the answer box has its own for the length.
const slot = () => screen.getAllByRole("status")[0];
const tab = (name: string) => screen.getByRole("tab", { name });
const settle = (ms = 0) => act(async () => void (await jest.advanceTimersByTimeAsync(ms)));
const deferred = () => {
  let resolve!: (v: unknown) => void;
  return { promise: new Promise((r) => (resolve = r)), resolve: (v: unknown) => act(async () => resolve(v)) };
};

async function list() {
  const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
  const view = render(<MockInterviewPage />);
  await user.click(tab("Report"));
  await settle();
  return { user, view };
}
type User = Awaited<ReturnType<typeof list>>["user"];
async function click(user: User, name: string | RegExp) {
  await user.click(button(name));
  await settle();
}
/** Continues the interview in the list. */
async function open(turns = ONE_OPEN, remainingMs = 20 * MIN) {
  a.continueInterview.mockResolvedValue(opened(turns, remainingMs));
  const { user, view } = await list();
  await click(user, /^Continue/);
  return { user, view };
}
async function pickCv(user: User) {
  await user.click(tab("Interview"));
  await user.upload(screen.getByLabelText(/resume/i), new File(["x"], "cv.pdf", { type: "application/pdf" }));
  await user.type(screen.getByLabelText("Target role"), "Engineer");
}

describe("opening", () => {
  it("shows everything saved, at the open question, with an empty focused box and the clock note", async () => {
    await open();
    expect(a.continueInterview).toHaveBeenCalledWith("old");
    expect(tab("Interview")).toHaveAttribute("aria-selected", "true");
    expect(log()).toHaveTextContent(/^Q oneA oneQ two$/);
    expect(screen.getByText("Question 2")).toBeInTheDocument();
    expect(box()).toHaveValue("");
    expect(box()).toHaveFocus();
    expect(box()).toHaveAccessibleDescription(`${MESSAGES.clockKeptRunning} Q two`);
    expect(log()).toHaveAttribute("tabindex", "0");
    expect(scrollTo.mock.calls[0][0]).toMatchObject({ behavior: "auto" });
    expect(screen.getByRole("timer")).toHaveTextContent("20:00");
    expect(a.submitInterviewAnswer).not.toHaveBeenCalled();
  });

  it("goes on like any interview: answer, then end", async () => {
    a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Q three" });
    a.endInterviewEarly.mockResolvedValue({ success: true, feedback: report });
    const { user } = await open();
    await user.type(box(), "A two");
    await click(user, "Submit answer");
    expect(a.submitInterviewAnswer).toHaveBeenCalledWith("old", { text: "A two", turnIndex: 1 });
    expect(screen.getByText("Q three")).toBeInTheDocument();
    expect(scrollTo).toHaveBeenLastCalledWith(expect.objectContaining({ behavior: "smooth" }));
    await user.click(screen.getByRole("link", { name: "Topics" }));
    await user.click(within(screen.getByRole("dialog", { name: MESSAGES.leaveTitle })).getByRole("button", { name: "Stay" }));
    await user.click(button("End interview"));
    await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "End interview" }));
    await settle();
    expect(a.endInterviewEarly).toHaveBeenCalledWith("old");
    expect(screen.getByText("Nice job")).toBeVisible();
  });

  it("offers Continue again after a reload", async () => {
    const { view } = await open();
    view.unmount();
    await list();
    expect(button("Continue (20 min left)")).toBeInTheDocument();
  });

  it("leaves nothing of an interview that was finished elsewhere, nor its note after a new start", async () => {
    a.submitInterviewAnswer.mockResolvedValue(fail("ALREADY_FINISHED", MESSAGES.alreadyFinished));
    const { user } = await list();
    await pickCv(user);
    await click(user, /^Start technical/);
    expect(screen.queryByText(MESSAGES.clockKeptRunning)).toBeNull();
    expect(box()).not.toHaveAttribute("aria-describedby");
    expect(screen.getByText(/Using uploaded file/)).toBeInTheDocument();
    await user.click(tab("Report"));
    noButton(/^Continue/);
    await user.click(tab("Interview"));
    await user.type(box(), "draft");
    await click(user, "Submit answer");
    await user.click(tab("Report"));
    a.continueInterview.mockResolvedValue(opened([{ question: "Q one" }]));
    await click(user, /^Continue/);
    expect(log()).toHaveTextContent(/^Q one$/);
    expect(box()).toHaveValue("");
    expect(box()).toHaveFocus();
    expect(slot()).toBeEmptyDOMElement();
    expect(screen.queryByText(/Using uploaded file/)).toBeNull();
    expect(button("End interview")).toBeInTheDocument();
  });

  it("leaves no practice feedback or retry behind", async () => {
    a.submitInterviewAnswer.mockResolvedValue({
      success: true, done: false, question: "Held", feedback: { score: 6, right: ["Good"], missing: [], strong: [] },
    });
    a.retryInterviewAnswer.mockResolvedValue(fail("ALREADY_FINISHED", MESSAGES.alreadyFinished));
    const { user } = await list();
    await pickCv(user);
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ sessionId: "s1", question: "New one", startedAt: new Date().toISOString(), durationMinutes: 30, mode: "practice", round: "technical" }),
    });
    await click(user, /^Start technical/);
    await user.type(box(), "first");
    await click(user, "Submit answer");
    await user.click(button("Retry this question"));
    await user.type(box(), "second");
    await click(user, "Submit answer");
    await user.click(tab("Report"));
    a.continueInterview.mockResolvedValue(opened());
    await click(user, /^Continue/);
    expect(screen.queryByRole("region", { name: "Feedback on this answer" })).toBeNull();
    expect(screen.queryByText(/Practice mode|Retrying|Held/)).toBeNull();
    expect(screen.getByText("Question 2")).toBeInTheDocument();
    expect(box()).toHaveValue("");
    a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Q three" });
    await user.type(box(), "A two");
    await click(user, "Submit answer");
    expect(a.submitInterviewAnswer).toHaveBeenLastCalledWith("old", { text: "A two", turnIndex: 1 });
    expect(screen.getByText("Q three")).toBeInTheDocument();
  });

  it("removes the note and offers Continue again after Back to setup", async () => {
    a.submitInterviewAnswer.mockResolvedValue(
      fail("AI_BUDGET_REACHED", questionBudget(2, new Date("2026-06-01T00:00:00Z")), { stage: "question", answerSaved: true, answeredCount: 2 })
    );
    const { user } = await open(MISSING);
    await user.click(tab("Report"));
    noButton(/^Continue/);
    await user.click(tab("Interview"));
    await click(user, "Back to setup");
    expect(screen.queryByText(MESSAGES.clockKeptRunning)).toBeNull();
    await user.click(tab("Report"));
    expect(button(/^Continue/)).toBeInTheDocument();
  });

  it("flag off: no Continue in the list, and an open interview keeps working", async () => {
    const { user, view } = await open();
    mockFlags.interview.finishRecovery = false;
    a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Q three" });
    await user.type(box(), "A two");
    await click(user, "Submit answer");
    expect(screen.getByText("Q three")).toBeInTheDocument();
    view.unmount();
    await list();
    expect(screen.getByText("In progress")).toBeInTheDocument();
    noButton(/^Continue/);
  });
});

describe("the view", () => {
  let focus: jest.SpyInstance;
  beforeEach(() => void (focus = jest.spyOn(HTMLElement.prototype, "focus")));
  afterEach(() => focus.mockRestore());
  /** The options of each focus move to `el`. */
  const moves = (el: HTMLElement) => focus.mock.calls.filter((_c, i) => focus.mock.contexts[i] === el).map(([o]) => Boolean(o?.preventScroll));

  it("shows the countdown and the note on opening, and scrolls to the box as usual later", async () => {
    a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Q three" });
    const { user } = await open();
    expect(box()).toHaveFocus();
    expect(moves(box())).toEqual([true]);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    const card = scrollIntoView.mock.contexts[0] as HTMLElement;
    expect(card).toContainElement(screen.getByRole("timer"));
    expect(card).toContainElement(screen.getByText(MESSAGES.clockKeptRunning));
    focus.mockClear();
    await user.type(box(), "A two");
    await click(user, "Submit answer");
    expect(moves(box())).toContain(false);
    expect(moves(box())).not.toContain(true);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("does the same when the next question is missing", async () => {
    const reply = deferred();
    a.submitInterviewAnswer.mockReturnValue(reply.promise);
    await open(MISSING);
    expect(slot()).toHaveFocus();
    expect(moves(slot())).toEqual([true]);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    await reply.resolve({ success: true, done: false, question: "Q three" });
    expect(moves(box())).toEqual([false]);
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
  });

  it("does not change Start", async () => {
    const { user } = await list();
    await pickCv(user);
    await click(user, /^Start technical/);
    expect(moves(box())).toEqual([false]);
    expect(scrollIntoView).not.toHaveBeenCalled();
  });
});

describe("the end of the interview card", () => {
  let bottom: number;
  let grow: () => void;
  let rect: jest.SpyInstance;
  const observe = jest.fn();
  const disconnect = jest.fn();
  const original = global.ResizeObserver;
  const blocks = () => scrollIntoView.mock.calls.map(([o]) => o.block);
  beforeEach(() => {
    bottom = window.innerHeight;
    rect = jest
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockImplementation(() => ({ top: 0, left: 0, right: 0, x: 0, y: 0, width: 0, height: 0, bottom }) as DOMRect);
    global.ResizeObserver = class {
      constructor(callback: () => void) {
        grow = callback;
      }
      observe = observe;
      disconnect = disconnect;
      unobserve() {}
    } as unknown as typeof ResizeObserver;
  });
  afterEach(() => {
    rect.mockRestore();
    global.ResizeObserver = original;
  });

  it("opens at the top when the whole card fits", async () => {
    await open();
    expect(blocks()).toEqual(["start"]);
  });

  it("shows the end of a card that does not fit", async () => {
    bottom = window.innerHeight + 1;
    await open();
    expect(blocks()).toEqual(["start", "end"]);
    expect(scrollIntoView.mock.contexts[1]).toBe(scrollIntoView.mock.contexts[0]);
  });

  it("shows the end again when the card grows past the screen", async () => {
    await open();
    expect(observe).toHaveBeenCalledWith(scrollIntoView.mock.contexts[0]);
    act(() => grow());
    expect(blocks()).toEqual(["start"]);
    bottom = window.innerHeight + 200;
    act(() => grow());
    expect(blocks()).toEqual(["start", "end"]);
  });

  it("still follows the size when a missing question brings the answer box", async () => {
    const reply = deferred();
    a.submitInterviewAnswer.mockReturnValue(reply.promise);
    await open(MISSING);
    await reply.resolve({ success: true, done: false, question: "Q three" });
    expect(box()).toBeInTheDocument();
    expect(disconnect).not.toHaveBeenCalled();
    bottom = window.innerHeight + 200;
    act(() => grow());
    expect(blocks()).toEqual(["start", "end"]);
  });

  it.each(["wheel", "touchmove", "pointerdown", "keydown"])("stops at the first %s", async (type) => {
    await open();
    expect(disconnect).not.toHaveBeenCalled();
    fireEvent(box(), new Event(type, { bubbles: true }));
    expect(disconnect).toHaveBeenCalledTimes(1);
    fireEvent(box(), new Event(type, { bubbles: true }));
    expect(disconnect).toHaveBeenCalledTimes(1);
  });

  it("stops when the page is left, and never watches after Start", async () => {
    const { view } = await open();
    view.unmount();
    expect(disconnect).toHaveBeenCalledTimes(1);
    observe.mockClear();
    const { user } = await list();
    await pickCv(user);
    await click(user, /^Start technical/);
    expect(observe).not.toHaveBeenCalled();
  });
});

it("marks the page only while an interview is live", async () => {
  const live = () => document.querySelector("[data-live-interview]");
  a.endInterviewEarly.mockResolvedValue({ success: true, feedback: report });
  const { user } = await list();
  await user.click(tab("Interview"));
  expect(live()).toBeNull();
  await user.click(tab("Report"));
  a.continueInterview.mockResolvedValue(opened());
  await click(user, /^Continue/);
  expect(live()).toContainElement(box());
  await user.click(button("End interview"));
  await user.click(within(screen.getByRole("alertdialog")).getByRole("button", { name: "End interview" }));
  await settle();
  expect(screen.getByText("Nice job")).toBeVisible();
  expect(live()).toBeNull();
});

describe("while opening", () => {
  async function opening() {
    const reply = deferred();
    a.continueInterview.mockReturnValue(reply.promise);
    const view = await list();
    await view.user.dblClick(button(/^Continue/));
    expect(button(MESSAGES.opening)).toBeInTheDocument();
    return { ...view, reply };
  }

  it("asks once, and Start does nothing by click or Enter", async () => {
    const { user, reply } = await opening();
    await pickCv(user);
    const start = button(/^Start technical/);
    expect(start).toHaveAttribute("aria-disabled", "true");
    await user.click(start);
    await user.type(screen.getByLabelText("Target role"), "x{Enter}");
    expect(fetchMock).not.toHaveBeenCalledWith("/api/interview/start", expect.anything());
    await reply.resolve(opened());
    expect(a.continueInterview).toHaveBeenCalledTimes(1);
    expect(screen.getByText("Q two")).toBeVisible();
  });

  it("opens the Interview tab from any other tab", async () => {
    const { user, reply } = await opening();
    await user.click(tab("Interview"));
    await user.click(tab("Report"));
    await reply.resolve(opened());
    expect(tab("Interview")).toHaveAttribute("aria-selected", "true");
  });

  it("a report opened meanwhile stays", async () => {
    a.getMyInterviewSessions.mockResolvedValue([past(), past({ id: "done", role: "Data", status: "completed", score: 7, remainingMs: 0 })]);
    a.getMyInterviewDetail.mockResolvedValue({
      id: "done", role: "Data", difficulty: "easy", durationMinutes: 30, createdAt: "2026-04-01T00:00:00Z", round: "technical",
      mode: "real", feedback: { ...report, summary: "Old report" }, turns: [],
    });
    const { user, reply } = await opening();
    await click(user, /Data/);
    await reply.resolve(opened(MISSING));
    expect(screen.getByText("Old report")).toBeVisible();
    expect(screen.queryByRole("log")).toBeNull();
    expect(a.submitInterviewAnswer).not.toHaveBeenCalled();
    await click(user, "Back");
    expect(button("Continue (20 min left)")).not.toHaveAttribute("aria-disabled");
  });

  it("a report that arrives after the interview opened does not replace it", async () => {
    a.getMyInterviewSessions.mockResolvedValue([past(), past({ id: "done", role: "Data", status: "completed", score: 7, remainingMs: 0 })]);
    const detail = deferred();
    a.getMyInterviewDetail.mockReturnValue(detail.promise);
    const { user, reply } = await opening();
    await click(user, /Data/);
    await reply.resolve(opened());
    await detail.resolve({
      id: "done", role: "Data", difficulty: "easy", durationMinutes: 30, createdAt: "2026-04-01T00:00:00Z", round: "technical",
      mode: "real", feedback: { ...report, summary: "Old report" }, turns: [],
    });
    expect(tab("Interview")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByText("Q two")).toBeVisible();
    a.submitInterviewAnswer.mockResolvedValue({ success: true, done: false, question: "Q three" });
    await user.type(box(), "A two");
    await click(user, "Submit answer");
    expect(a.submitInterviewAnswer).toHaveBeenCalledWith("old", { text: "A two", turnIndex: 1 });
  });

  it.each([
    ["an interview without a question", opened(MISSING)],
    ["a refusal", fail("OPEN_FAILED", MESSAGES.openFailed)],
  ])("leaving the page: %s starts no request", async (_n, result) => {
    const { view, reply } = await opening();
    view.unmount();
    const reads = a.getMyInterviewSessions.mock.calls.length;
    await reply.resolve(result);
    await settle(5000);
    expect(a.submitInterviewAnswer).not.toHaveBeenCalled();
    expect(a.getMyInterviewSessions).toHaveBeenCalledTimes(reads);
  });

  it("a rejected request shows the text; Continue and Start work again", async () => {
    a.continueInterview.mockRejectedValue(new Error("offline"));
    const { user } = await list();
    await click(user, /^Continue/);
    expect(screen.getByText(MESSAGES.openFailed)).toBeInTheDocument();
    expect(button(/^Continue/)).toHaveFocus();
    await pickCv(user);
    await click(user, /^Start technical/);
    expect(screen.getByText("New one")).toBeInTheDocument();
  });

  it("time up before the reply: does not open and scores nothing", async () => {
    a.continueInterview.mockResolvedValue(fail("TIME_UP", timeUpForInterview(1), { answeredCount: 1 }));
    const { user } = await list();
    await click(user, /^Continue/);
    expect(screen.getByText(timeUpForInterview(1))).toBeInTheDocument();
    expect(screen.queryByRole("log")).toBeNull();
    expect(button("Get feedback on your 1 answer")).toHaveFocus();
    expect(a.endInterviewEarly).not.toHaveBeenCalled();
    expect(a.finishPastInterview).not.toHaveBeenCalled();
  });
});

it("while an interview is starting, no row offers Continue", async () => {
  const reply = deferred();
  const { user } = await list();
  await pickCv(user);
  fetchMock.mockReturnValue(reply.promise);
  await click(user, /^Start technical/);
  await user.click(tab("Report"));
  noButton(/^Continue/);
  await reply.resolve({ ok: false, json: async () => ({ error: "No" }) });
  expect(button(/^Continue/)).toBeInTheDocument();
});

describe("the clock", () => {
  it.each([-5, 5])("a device clock %i hours off does not change the countdown", async (hours) => {
    jest.setSystemTime(START + hours * 60 * MIN);
    await open(ONE_OPEN, 12 * MIN);
    expect(screen.getByRole("timer")).toHaveTextContent("12:00");
    expect(a.endInterviewEarly).not.toHaveBeenCalled();
  });

  it("counts from the reply, not from the click, and drops by the time asleep", async () => {
    const reply = deferred();
    a.continueInterview.mockReturnValue(reply.promise);
    const { user } = await list();
    await user.click(button(/^Continue/));
    await settle(40_000);
    await reply.resolve(opened(ONE_OPEN, 15 * MIN));
    expect(screen.getByRole("timer")).toHaveTextContent("15:00");
    jest.setSystemTime(Date.now() + 10 * MIN);
    await settle(1000);
    expect(screen.getByRole("timer")).toHaveTextContent("4:59");
  });

  it("a late tick of the earlier interview does not touch the one just opened, which ends once at its own time", async () => {
    a.submitInterviewAnswer.mockResolvedValue(fail("ALREADY_FINISHED", MESSAGES.alreadyFinished));
    a.endInterviewEarly.mockReturnValue(new Promise(() => {}));
    const { user } = await list();
    await pickCv(user);
    const intervals = jest.spyOn(global, "setInterval");
    await click(user, /^Start technical/);
    const ticks = intervals.mock.calls.filter(([, ms]) => ms === 1000).map(([callback]) => callback);
    intervals.mockRestore();
    expect(ticks).not.toHaveLength(0);
    await user.type(box(), "draft");
    await click(user, "Submit answer");
    await user.click(tab("Report"));
    a.continueInterview.mockImplementation(async () => {
      // Past the end of the earlier interview, before the page has rendered the next one.
      jest.setSystemTime(START + 40 * MIN);
      a.getMyInterviewSessions.mockImplementationOnce(async () => {
        ticks.forEach((tick) => tick());
        return [past()];
      });
      return opened(ONE_OPEN, 5000);
    });
    await click(user, /^Continue/);
    expect(screen.getByRole("timer")).toHaveTextContent("0:05");
    expect(screen.queryByText(/Time's up/)).toBeNull();
    expect(button("End interview")).toBeInTheDocument();
    expect(a.endInterviewEarly).not.toHaveBeenCalled();
    await settle(8000);
    expect(a.endInterviewEarly.mock.calls).toEqual([["old"]]);
  });

  it("time up with the interview open ends it once; no row offers Continue", async () => {
    a.endInterviewEarly.mockResolvedValue(fail("SCORING_FAILED", scoringFailed(1), { stage: "scoring", answeredCount: 1 }));
    const { user } = await open(ONE_OPEN, 5000);
    await settle(6000);
    expect(a.endInterviewEarly.mock.calls).toEqual([["old"]]);
    noBox();
    await user.click(tab("Report"));
    noButton(/^Continue/);
  });
});

describe("a missing question", () => {
  it("opens at once, fetches it once with the saved answer, then shows it", async () => {
    const reply = deferred();
    a.submitInterviewAnswer.mockReturnValue(reply.promise);
    const { user } = await open(MISSING);
    expect(log()).toHaveTextContent(/^Q oneA oneQ twoA two$/);
    expect(slot()).toHaveTextContent(MESSAGES.gettingQuestion);
    expect(slot()).toHaveFocus();
    expect(screen.getByText("2 answered")).toBeInTheDocument();
    expect(screen.queryByText(/^Question/)).toBeNull();
    expect(screen.queryByText("Interviewer is typing")).toBeNull();
    noBox();
    await user.click(button("End interview"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(a.submitInterviewAnswer.mock.calls).toEqual([["old", { text: "A two", turnIndex: 1 }]]);
    await reply.resolve({ success: true, done: false, question: "Q three" });
    expect(log()).toHaveTextContent(/A twoQ three$/);
    expect(screen.getByText("Question 3")).toBeInTheDocument();
    expect(slot()).toBeEmptyDOMElement();
    expect(box()).toHaveFocus();
    expect(a.submitInterviewAnswer).toHaveBeenCalledTimes(1);
  });

  it("fetches once in strict mode", async () => {
    a.continueInterview.mockResolvedValue(opened(MISSING));
    a.submitInterviewAnswer.mockReturnValue(new Promise(() => {}));
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    render(<React.StrictMode><MockInterviewPage /></React.StrictMode>);
    await user.click(tab("Report"));
    await settle();
    await click(user, /^Continue/);
    await settle(3000);
    expect(a.submitInterviewAnswer).toHaveBeenCalledTimes(1);
  });

  it("being prepared elsewhere: both buttons, no retry by itself, then everything saved meanwhile", async () => {
    a.submitInterviewAnswer.mockResolvedValue(pending);
    const { user } = await open(MISSING);
    expect(slot()).toHaveTextContent(MESSAGES.questionPending);
    expect(slot()).toHaveFocus();
    expect(button("Get feedback on your 2 answers")).toBeInTheDocument();
    expect(log()).toHaveTextContent(/A two$/);
    await settle(10_000);
    expect(a.submitInterviewAnswer).toHaveBeenCalledTimes(1);

    const turns = [...MISSING, { question: "Q three", answer: "A three" }];
    const reply = deferred();
    a.submitInterviewAnswer
      .mockResolvedValueOnce({ success: true, done: false, question: "Q three", turns })
      .mockReturnValueOnce(reply.promise);
    scrollTo.mockClear();
    await user.dblClick(button("Try again"));
    await settle();
    // Again no question is open, so it loads the one after everything saved.
    expect(log()).toHaveTextContent(/Q threeA three$/);
    expect(slot()).toHaveTextContent(MESSAGES.gettingQuestion);
    noBox();
    expect(a.submitInterviewAnswer).toHaveBeenCalledTimes(3);
    expect(a.submitInterviewAnswer).toHaveBeenLastCalledWith("old", { text: "A three", turnIndex: 2 });
    expect(scrollTo).toHaveBeenCalledWith(expect.objectContaining({ behavior: "auto" }));
    await reply.resolve({
      success: true, done: false, question: "Q four",
      turns: [...turns, { question: "Q four", answer: "A four" }, { question: "Q five" }],
    });
    expect(log()).toHaveTextContent(/Q fourA fourQ five$/);
    expect(screen.getByText("Question 5")).toBeInTheDocument();
    expect(box()).toHaveValue("");
    expect(box()).toHaveFocus();
  });

  it.each([
    ["the daily limit", fail("AI_LIMIT_REACHED", questionLimit(), { stage: "question", answerSaved: true, answeredCount: 2 }), questionLimit(), ["Get feedback on your 2 answers"]],
    ["the monthly cap", fail("AI_BUDGET_REACHED", questionBudget(2, new Date("2026-06-01T00:00:00Z")), { stage: "question", answerSaved: true, answeredCount: 2 }), questionBudget(2, new Date("2026-06-01T00:00:00Z")), ["Back to setup"]],
    ["another failure", fail("QUESTION_FAILED", questionFailed(), { stage: "question", answerSaved: true, answeredCount: 2 }), questionFailed(), ["Try again", "Get feedback on your 2 answers"]],
    ["a lost connection", null, questionFailed(), ["Try again", "Get feedback on your 2 answers"]],
  ])("%s keeps the answers and shows the message with its buttons", async (_n, result, text, names) => {
    if (result) a.submitInterviewAnswer.mockResolvedValue(result);
    else a.submitInterviewAnswer.mockRejectedValue(new Error("offline"));
    await open(MISSING);
    expect(slot()).toHaveTextContent(text);
    expect(log()).toHaveTextContent(/^Q oneA oneQ twoA two$/);
    noBox();
    for (const name of names) expect(button(name)).toBeInTheDocument();
    for (const name of ["Try again", "Get feedback on your 2 answers", "Back to setup"].filter((n) => !names.includes(n))) noButton(name);
  });

  it.each([
    ["the next question", { success: true, done: false, question: "Q three" }],
    ["a further interview", { success: true, done: false, question: "Q x", turns: [...MISSING, { question: "Q x", answer: "A x" }, { question: "Q three" }] }],
  ])("time ends during the fetch: %s arrives late, is not shown, and it ends once", async (_n, result) => {
    const reply = deferred();
    const end = deferred();
    a.submitInterviewAnswer.mockReturnValue(reply.promise);
    a.endInterviewEarly.mockReturnValue(end.promise);
    await open(MISSING, 5000);
    await settle(6000);
    expect(a.endInterviewEarly).not.toHaveBeenCalled();
    await reply.resolve(result);
    expect(screen.queryByText("Q three")).toBeNull();
    noBox();
    expect(slot()).toHaveTextContent(MESSAGES.preparing);
    await end.resolve({ success: true, feedback: report });
    expect(screen.getByText("Nice job")).toBeVisible();
    expect(a.endInterviewEarly).toHaveBeenCalledTimes(1);
    expect(a.submitInterviewAnswer).toHaveBeenCalledTimes(1);
  });

  it("time ends in the waiting state: scoring starts and an open confirmation closes", async () => {
    a.submitInterviewAnswer.mockResolvedValue(pending);
    a.endInterviewEarly.mockReturnValue(new Promise(() => {}));
    const { user } = await open(MISSING, 20_000);
    await user.click(button(/Get feedback/));
    expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    await settle(21_000);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    expect(a.endInterviewEarly).toHaveBeenCalledTimes(1);
  });

  it("no time left when it opens: scores, and does not fetch", async () => {
    a.endInterviewEarly.mockReturnValue(new Promise(() => {}));
    await open(MISSING, 200);
    expect(a.endInterviewEarly).toHaveBeenCalledTimes(1);
    expect(a.submitInterviewAnswer).not.toHaveBeenCalled();
  });
});

it("a submitted form does nothing while Continue is loading, not even its checks", async () => {
  // Enter submits the form even though the button is only aria-disabled.
  a.continueInterview.mockReturnValue(new Promise(() => {}));
  const { user } = await list();
  await user.click(button(/^Continue/));
  await user.click(tab("Interview"));
  fireEvent.submit(screen.getByLabelText("Target role").closest("form")!);
  expect(screen.queryByText(/Upload your resume \(PDF or DOCX\)/)).toBeNull();
});
