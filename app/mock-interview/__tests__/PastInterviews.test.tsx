import { useState } from "react";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("../../interview-actions", () => ({ finishPastInterview: jest.fn(), closePastInterview: jest.fn() }));

import * as actions from "../../interview-actions";
import type { InterviewSummary } from "../../interview-actions";
import PastInterviews from "../PastInterviews";
import { MESSAGES, scoringFailed } from "@/lib/interview/messages";

const finish = actions.finishPastInterview as jest.Mock;
const close = actions.closePastInterview as jest.Mock;
const OLD = "2025-01-01T00:00:00Z";
const row = (over: Partial<InterviewSummary> = {}): InterviewSummary => ({
  id: "1",
  role: "Backend",
  difficulty: "easy",
  durationMinutes: 30,
  status: "in_progress",
  answeredCount: 4,
  createdAt: OLD,
  round: "technical",
  mode: "real",
  ...over,
});
const detail = { id: "1", role: "Backend", feedback: { summary: "s", strengths: [], improvements: [], score: 7 } };
const onDetail = jest.fn();
const onRefresh = jest.fn();
const onOpen = jest.fn();

function show(sessions: InterviewSummary[], over: Partial<React.ComponentProps<typeof PastInterviews>> = {}) {
  let update!: (rows: InterviewSummary[]) => void;
  function Host() {
    const [rows, setRows] = useState(sessions);
    update = setRows;
    return (
      <PastInterviews visible sessions={rows} openSessionId={null} recoveryOn roundsOn={false} error={null}
        onOpen={onOpen} onDetail={onDetail} onRefresh={onRefresh} {...over} />
    );
  }
  render(<Host />);
  return { user: userEvent.setup(), update: (rows: InterviewSummary[]) => act(() => update(rows)) };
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
  const { user } = show([row({ createdAt: new Date().toISOString() })]);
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
  const createdAt = new Date().toISOString();
  const { user } = show([row({ createdAt }), row({ id: "2", answeredCount: 0, createdAt })]);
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
