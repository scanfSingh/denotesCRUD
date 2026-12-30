import { useState } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("../../interview-actions", () => ({ finishPastInterview: jest.fn(), closePastInterview: jest.fn() }));

import * as actions from "../../interview-actions";
import type { InterviewSummary } from "../../interview-actions";
import PastInterviews from "../PastInterviews";
import { MESSAGES, noMoreQuestions, scoringFailed, timeUpForInterview } from "@/lib/interview/messages";

const finish = actions.finishPastInterview as jest.Mock;
const close = actions.closePastInterview as jest.Mock;
const OLD = "2025-01-01T00:00:00Z";
const row = (over: Partial<InterviewSummary> = {}): InterviewSummary => ({
  id: "1",
  role: "Backend",
  roleGiven: true,
  difficulty: "easy",
  durationMinutes: 30,
  status: "in_progress",
  answeredCount: 4,
  createdAt: OLD,
  round: "technical",
  mode: "real",
  remainingMs: 0,
  canContinue: true,
  ...over,
});
const detail = { id: "1", role: "Backend", feedback: { summary: "s", strengths: [], improvements: [], score: 7 } };
const onDetail = jest.fn();
const onRefresh = jest.fn();
const onOpen = jest.fn();
const onContinue = jest.fn();
const MIN = 60_000;

function show(sessions: InterviewSummary[], over: Partial<React.ComponentProps<typeof PastInterviews>> = {}) {
  let update!: (list: { rows: InterviewSummary[]; receivedAt: number }) => void;
  function Host() {
    const [list, setList] = useState({ rows: sessions, receivedAt: Date.now() });
    update = setList;
    return (
      <PastInterviews visible sessions={list.rows} receivedAt={list.receivedAt} continueOn onContinue={onContinue} openSessionId={null} recoveryOn roundsOn={false} error={null}
        onOpen={onOpen} onDetail={onDetail} onRefresh={onRefresh} {...over} />
    );
  }
  render(<Host />);
  return {
    user: userEvent.setup({ delay: null }),
    update: (rows: InterviewSummary[]) => act(() => update({ rows, receivedAt: Date.now() })),
  };
}
const btn = (name: string | RegExp) => screen.getByRole("button", { name });

beforeEach(() => {
  jest.resetAllMocks();
  onRefresh.mockResolvedValue(undefined);
});

it("offers feedback with the number of answers, described by its row", () => {
  show([row(), row({ id: "2", role: "Data", answeredCount: 1 })]);
  expect(screen.getAllByText("Not finished")).toHaveLength(2);
  expect(btn("Get feedback on your 4 answers")).toHaveAccessibleDescription(/Backend.*easy/);
  expect(btn("Get feedback on your 1 answer")).toHaveAccessibleDescription(/Data/);
});

it.each([
  ["the flag is off", { recoveryOn: false }],
  ["the interview is open in this page", { openSessionId: "1" }],
])("shows In progress without a button when %s", (_n, over) => {
  show([row()], over);
  expect(screen.getByText("In progress")).toBeInTheDocument();
  expect(screen.queryByRole("button")).toBeNull();
});

it("scores without asking after the time, blocks other rows and repeated clicks, and hands over the report", async () => {
  let done!: (v: unknown) => void;
  finish.mockReturnValue(new Promise((r) => (done = r)));
  const { user } = show([row(), row({ id: "2", role: "Data", answeredCount: 0 })]);
  await user.click(btn("Get feedback on your 4 answers"));
  const pending = btn(MESSAGES.preparing);
  expect(pending).toHaveAttribute("aria-disabled", "true");
  expect(pending).toHaveFocus();
  expect(screen.getAllByRole("status")[0]).toHaveTextContent(MESSAGES.preparing);
  await user.click(pending);
  expect(btn("Close interview")).toHaveAttribute("aria-disabled", "true");
  await user.click(btn("Close interview"));
  expect(finish).toHaveBeenCalledTimes(1);
  expect(finish).toHaveBeenCalledWith("1");
  expect(close).not.toHaveBeenCalled();
  await act(async () => done({ success: true, detail }));
  expect(onDetail).toHaveBeenCalledWith(detail);
  expect(onRefresh).toHaveBeenCalled();
  expect(screen.getByText("7/10")).toBeInTheDocument();
});

it("asks first while time remains; Cancel and Escape change nothing and return focus", async () => {
  const { user } = show([row({ remainingMs: 10 * MIN })]);
  await user.click(btn(/Get feedback/));
  const strip = screen.getByRole("alertdialog", { name: MESSAGES.confirmFinish });
  expect(within(strip).getByRole("button", { name: "Cancel" })).toHaveFocus();
  await user.keyboard("{Escape}");
  expect(btn("Get feedback on your 4 answers")).toHaveFocus();
  await user.click(btn(/Get feedback/));
  await user.click(btn("Cancel"));
  expect(btn("Get feedback on your 4 answers")).toHaveFocus();
  expect(finish).not.toHaveBeenCalled();
  finish.mockResolvedValue({ success: true, detail });
  await user.click(btn(/Get feedback/));
  await user.click(btn("Get feedback"));
  await waitFor(() => expect(onDetail).toHaveBeenCalledTimes(1));
});

it("keeps only one confirmation open", async () => {
  const { user } = show([row({ remainingMs: MIN }), row({ id: "2", answeredCount: 0, remainingMs: MIN })]);
  await user.click(btn(/Get feedback/));
  await user.click(btn("Close interview"));
  expect(screen.getByRole("alertdialog")).toHaveAccessibleName(MESSAGES.confirmClose);
});

it("shows a failure in the row, keeps the button and focus, and clears it on the next try", async () => {
  finish.mockResolvedValueOnce({ success: false, code: "SCORING_FAILED", stage: "scoring", error: scoringFailed(4), answeredCount: 4 });
  const { user } = show([row()]);
  await user.click(btn(/Get feedback/));
  const slot = screen.getByRole("status");
  await waitFor(() => expect(slot).toHaveTextContent(scoringFailed(4)));
  expect(btn("Get feedback on your 4 answers")).toHaveFocus();
  expect(onRefresh).toHaveBeenCalledTimes(1);
  finish.mockRejectedValueOnce(new Error("socket hang up"));
  await user.click(btn(/Get feedback/));
  await waitFor(() => expect(slot).toHaveTextContent(scoringFailed()));
  expect(screen.queryByText(/socket/)).toBeNull();
});

it("does not read the list again when signed out, so the message stays", async () => {
  finish.mockResolvedValue({ success: false, code: "UNAUTHORIZED", error: "Unauthorized" });
  const { user } = show([row()]);
  await user.click(btn(/Get feedback/));
  expect(await screen.findByText("Unauthorized")).toBeInTheDocument();
  expect(onRefresh).not.toHaveBeenCalled();
});

it("closes an interview without answers and focuses the message", async () => {
  close.mockResolvedValue({ success: true });
  const { user } = show([row({ answeredCount: 0 })]);
  await user.click(btn("Close interview"));
  expect(await screen.findByText("Ended - no answers")).toBeInTheDocument();
  const slot = screen.getByRole("status");
  expect(slot).toHaveTextContent(MESSAGES.closed);
  await waitFor(() => expect(slot).toHaveFocus());
  expect(finish).not.toHaveBeenCalled();
  expect(screen.queryByRole("button")).toBeNull();
});

it("offers feedback when answers appeared meanwhile", async () => {
  close.mockResolvedValue({ success: false, code: "ANSWERS_APPEARED", error: MESSAGES.answersAppeared, answeredCount: 2 });
  const { user } = show([row({ answeredCount: 0 })]);
  await user.click(btn("Close interview"));
  expect(await screen.findByText(MESSAGES.answersAppeared)).toBeInTheDocument();
  await waitFor(() => expect(btn("Get feedback on your 2 answers")).toHaveFocus());
});

it("shows the close text when closing fails", async () => {
  close.mockRejectedValue(new Error("x"));
  const { user } = show([row({ answeredCount: 0 })]);
  await user.click(btn("Close interview"));
  expect(await screen.findByText(MESSAGES.closeFailed)).toBeInTheDocument();
  expect(btn("Close interview")).toHaveFocus();
});

it("moves focus to the message when the row can no longer be finished", async () => {
  close.mockResolvedValue({ success: false, code: "ALREADY_FINISHED", error: MESSAGES.alreadyFinishedClose });
  const view = show([row({ answeredCount: 0 })]);
  onRefresh.mockImplementation(async () => view.update([row({ status: "completed", score: 6 })]));
  await view.user.click(btn("Close interview"));
  expect(await screen.findByText("6/10")).toBeInTheDocument();
  expect(screen.getByRole("status")).toHaveTextContent(MESSAGES.alreadyFinishedClose);
  await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
});

it("opens a completed row", async () => {
  const { user } = show([row({ status: "completed", score: 7 })]);
  await user.click(btn(/Backend/));
  expect(onOpen).toHaveBeenCalledWith("1");
});

describe("Continue", () => {
  // Half a minute more, so a tick of the real clock does not change the label.
  const TEN = 10.5 * MIN;
  const FIVE = 5.5 * MIN;
  const left = (ms: number, over: Partial<InterviewSummary> = {}) => row({ remainingMs: ms, ...over });
  const noContinue = () => expect(screen.queryByRole("button", { name: /^(Continue|Opening)/ })).toBeNull();
  const refuse = (code: string, error: string, over = {}) => onContinue.mockResolvedValue({ success: false, code, error, ...over });

  it.each([
    [4, "Get feedback on your 4 answers"],
    [0, "Close interview"],
  ])("comes first, beside the other button, with %i answers", (answeredCount, other) => {
    show([left(24 * MIN + 59_000, { answeredCount })]);
    const [first, second] = screen.getAllByRole("button");
    expect(first).toHaveAccessibleName("Continue (24 min left)");
    expect(first).toHaveTextContent("Continue (24 min left)");
    expect(first).toHaveAccessibleDescription(/Backend.*easy/);
    expect(second).toHaveAccessibleName(other);
  });

  it.each([
    ["the time is up", { remainingMs: 0 }, {}],
    ["it can't be continued", { canContinue: false }, {}],
    ["it is finished", { status: "completed", score: 5 }, {}],
    ["the flag is off", {}, { recoveryOn: false }],
    ["an interview is open or starting", {}, { continueOn: false }],
    ["an older server sent the list", { remainingMs: undefined, canContinue: undefined }, {}],
  ] as const)("is not shown when %s", (_n, over, props) => {
    show([left(10 * MIN, over as Partial<InterviewSummary>)], props);
    noContinue();
  });

  it("asks nothing before finishing when no time is left", async () => {
    finish.mockResolvedValue({ success: true, detail });
    const { user } = show([left(0, { createdAt: new Date().toISOString() })]);
    await user.click(btn(/Get feedback/));
    expect(finish).toHaveBeenCalledTimes(1);
  });

  describe("countdown", () => {
    const NOW = new Date("2026-05-01T10:00:00Z").getTime();
    beforeEach(() => void jest.useFakeTimers({ now: NOW }));
    afterEach(() => jest.useRealTimers());
    const pass = (ms: number) => act(() => jest.advanceTimersByTime(ms));

    it("counts down, and at zero goes away without a list read", () => {
      show([left(61_000)]);
      expect(btn("Continue (1 min left)")).toBeInTheDocument();
      pass(2000);
      expect(btn("Continue (less than 1 min left)")).toBeInTheDocument();
      pass(59_000);
      noContinue();
      expect(btn(/Get feedback/)).not.toHaveFocus();
      expect(onRefresh).not.toHaveBeenCalled();
      expect(jest.getTimerCount()).toBe(0);
    });

    it("hands its focus to the other button at zero", () => {
      show([left(5000)]);
      act(() => btn(/Continue/).focus());
      pass(5000);
      noContinue();
      expect(btn(/Get feedback/)).toHaveFocus();
    });

    it("keeps an open confirmation at zero and does not come back after Cancel", async () => {
      const { user } = show([left(5000)]);
      await user.click(btn(/Get feedback/));
      noContinue();
      pass(5000);
      expect(btn("Cancel")).toHaveFocus();
      await user.click(btn("Cancel"));
      noContinue();
      expect(btn(/Get feedback/)).toHaveFocus();
    });

    it.each([-5, 5])("ignores a device clock that is %i hours off", async (hours) => {
      // createdAt is the server's; the device clock says something else.
      const createdAt = new Date(NOW + hours * 60 * MIN).toISOString();
      const { user } = show([left(20 * MIN, { createdAt })]);
      expect(btn("Continue (20 min left)")).toBeInTheDocument();
      await user.click(btn(/Get feedback/));
      expect(screen.getByRole("alertdialog")).toBeInTheDocument();
    });

    it("drops by the time the device was asleep with one tick", () => {
      show([left(20 * MIN)]);
      jest.setSystemTime(NOW + 10 * MIN);
      pass(1000);
      expect(btn("Continue (9 min left)")).toBeInTheDocument();
    });

    it("reads Opening... until the reply, also past zero", async () => {
      let done!: (v: unknown) => void;
      onContinue.mockReturnValue(new Promise((r) => (done = r)));
      const { user } = show([left(5000)]);
      await user.click(btn(/Continue/));
      pass(9000);
      expect(btn(MESSAGES.opening)).toHaveFocus();
      await act(async () => done({ success: false, code: "OPEN_FAILED", error: MESSAGES.openFailed }));
      noContinue();
      expect(btn(/Get feedback/)).toHaveFocus();
    });
  });

  it("starts one request, and blocks every other button that would start one", async () => {
    let done!: (v: unknown) => void;
    onContinue.mockReturnValue(new Promise((r) => (done = r)));
    const { user } = show([left(TEN), left(FIVE, { id: "2" })]);
    await user.click(screen.getAllByRole("button", { name: /Get feedback/ })[1]);
    await user.dblClick(btn("Continue (10 min left)"));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    const opening = btn(MESSAGES.opening);
    expect(opening).toHaveAttribute("aria-disabled", "true");
    expect(opening).toHaveFocus();
    expect(screen.getAllByRole("status")[0]).toBeEmptyDOMElement();
    const others = [btn("Continue (5 min left)"), ...screen.getAllByRole("button", { name: /Get feedback/ })];
    for (const other of others) {
      expect(other).toHaveAttribute("aria-disabled", "true");
      await user.click(other);
    }
    expect(onContinue).toHaveBeenCalledTimes(1);
    expect(onContinue).toHaveBeenCalledWith("1");
    expect(finish).not.toHaveBeenCalled();
    expect(screen.queryByRole("alertdialog")).toBeNull();
    // A report was opened first: nothing to say, the row is idle again.
    await act(async () => done(null));
    expect(btn("Continue (10 min left)")).not.toHaveAttribute("aria-disabled");
    expect(onRefresh).not.toHaveBeenCalled();
  });

  it("is blocked while a report is being prepared", async () => {
    finish.mockReturnValue(new Promise(() => {}));
    const { user } = show([left(0), left(FIVE, { id: "2" })]);
    await user.click(screen.getAllByRole("button", { name: /Get feedback/ })[0]);
    expect(btn(/Continue/)).toHaveAttribute("aria-disabled", "true");
    await user.click(btn(/Continue/));
    expect(onContinue).not.toHaveBeenCalled();
  });

  it.each([
    ["OPEN_FAILED", MESSAGES.openFailed, {}],
    ["SCORING_IN_PROGRESS", MESSAGES.scoringInProgress, { answeredCount: 4 }],
  ])("%s keeps Continue with its focus, and shows the text", async (code, text, over) => {
    refuse(code, text, over);
    const { user } = show([left(TEN)]);
    await user.click(btn(/Continue/));
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(btn("Continue (10 min left)")).toHaveFocus();
    expect(onRefresh).toHaveBeenCalledTimes(1);
    onContinue.mockReturnValue(new Promise(() => {}));
    await user.click(btn(/Continue/));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it.each([
    ["TIME_UP", timeUpForInterview(5), 5, "Get feedback on your 5 answers"],
    ["TIME_UP", timeUpForInterview(0), 0, "Close interview"],
    ["NOT_CONTINUABLE", noMoreQuestions(5), 5, "Get feedback on your 5 answers"],
    ["NOT_CONTINUABLE", MESSAGES.practiceNotContinued, 5, "Get feedback on your 5 answers"],
  ])("%s removes Continue for good and focuses the other button (%s)", async (code, text, answeredCount, other) => {
    refuse(code, text, { answeredCount });
    const stale = left(TEN, { answeredCount: 0 });
    const view = show([stale]);
    await view.user.click(btn(/Continue/));
    expect(await screen.findByText(text)).toBeInTheDocument();
    await waitFor(() => expect(btn(other)).toHaveFocus());
    view.update([stale]);
    noContinue();
  });

  it("finished elsewhere: the text stays beside the score, with the focus", async () => {
    refuse("ALREADY_FINISHED", MESSAGES.alreadyFinishedClose);
    const view = show([left(TEN)]);
    onRefresh.mockImplementation(async () => view.update([row({ status: "completed", score: 6 })]));
    await view.user.click(btn(/Continue/));
    expect(await screen.findByText("6/10")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(MESSAGES.alreadyFinishedClose);
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
  });

  it("closed elsewhere without answers", async () => {
    refuse("ALREADY_FINISHED", MESSAGES.closed, { answeredCount: 0 });
    const { user } = show([left(TEN, { answeredCount: 0 })]);
    await user.click(btn(/Continue/));
    expect(await screen.findByText("Ended - no answers")).toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent(MESSAGES.closed);
    await waitFor(() => expect(screen.getByRole("status")).toHaveFocus());
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does not read the list again when signed out", async () => {
    refuse("UNAUTHORIZED", "Unauthorized");
    const { user } = show([left(TEN)]);
    await user.click(btn(/Continue/));
    expect(await screen.findByText("Unauthorized")).toBeInTheDocument();
    expect(onRefresh).not.toHaveBeenCalled();
  });
});
