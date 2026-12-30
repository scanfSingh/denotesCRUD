import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import CvSection from "../CvSection";
import {
  deleteMyCv,
  getCvCleanupCounts,
  getJobReadyState,
  restoreCvPrompt,
  restoreSkippedCvTopics,
  setInterviewFeedbackAppend,
} from "@/app/job-ready-actions";
import type { JobReadyView } from "@/lib/jobReady/types";

import { PrivacyLinkProvider } from "@/app/components/PrivacyLink";
let flags: Record<string, Record<string, boolean>>;
jest.mock("@/app/components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
jest.mock("@/app/job-ready-actions", () => ({
  getJobReadyState: jest.fn(),
  deleteMyCv: jest.fn(),
  getCvCleanupCounts: jest.fn(),
  restoreCvPrompt: jest.fn(),
  restoreSkippedCvTopics: jest.fn(),
  setInterviewFeedbackAppend: jest.fn(),
}));
const mockHook = jest.fn();
jest.mock("@/app/components/home/useCvUpload", () => ({ useCvUpload: (...a: unknown[]) => mockHook(...a) }));

const getState = getJobReadyState as jest.Mock;
const del = deleteMyCv as jest.Mock;
const getCounts = getCvCleanupCounts as jest.Mock;
const restorePrompt = restoreCvPrompt as jest.Mock;
const restoreSkipped = restoreSkippedCvTopics as jest.Mock;
const setAppend = setInterviewFeedbackAppend as jest.Mock;

const base: JobReadyView = {
  enabled: true,
  aiConfigured: true,
  hasCv: true,
  fileName: "cv.pdf",
  updatedAt: "2026-02-01T00:00:00.000Z",
  dismissed: false,
  skippedCount: 0,
  generation: { status: "done", done: 5, total: 5, failed: 0 },
  feedbackAppend: true,
};

const upload = jest.fn();
const retry = jest.fn();

beforeEach(() => {
  jest.clearAllMocks();
  flags = { jobReady: { cvOnboarding: true }, topics: { enabled: true } };
  getState.mockResolvedValue(base);
  mockHook.mockImplementation((initial: JobReadyView | null) => ({ view: initial, phase: "idle", error: null, stalled: false, upload, retry, start: retry }));
  del.mockResolvedValue({ success: true, removedTopics: 0, keptTopics: 5, scrubbedSessions: 0 });
  restorePrompt.mockResolvedValue({ success: true });
  restoreSkipped.mockResolvedValue({ success: true, cleared: 2 });
  setAppend.mockResolvedValue({ success: true });
  getCounts.mockResolvedValue({ success: true, topics: 3, kept: 5, subtopics: 2, notes: 4 });
});

async function renderLoaded(view: JobReadyView = base) {
  getState.mockResolvedValue(view);
  render(<CvSection />);
  await screen.findByRole("heading", { name: "Career / CV" });
}

describe("visibility", () => {
  it("renders nothing and does not fetch when the flag is off", () => {
    flags = { jobReady: { cvOnboarding: false }, topics: { enabled: true } };
    const { container } = render(<CvSection />);
    expect(container).toBeEmptyDOMElement();
    expect(getState).not.toHaveBeenCalled();
  });

  it("shows the CV on file and the past-interview copy notice", async () => {
    await renderLoaded();
    expect(screen.getByText("cv.pdf")).toBeInTheDocument();
    expect(screen.getByText("5 topics created from your CV.")).toBeInTheDocument();
    expect(screen.getByText("Past mock interviews keep a copy of your CV text.")).toBeInTheDocument();
    expect(screen.getByLabelText("Replace CV")).toHaveAttribute("type", "file");
  });

  it("with no CV offers an upload and hides Delete CV", async () => {
    await renderLoaded({ ...base, hasCv: false, fileName: undefined, generation: null });
    expect(screen.getByLabelText(/Upload CV/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Delete CV" })).toBeNull();
  });
});

describe("restore the prompt", () => {
  it("is offered when dismissed, with no CV required, and calls restoreCvPrompt", async () => {
    await renderLoaded({ ...base, hasCv: false, dismissed: true, generation: null });
    getState.mockResolvedValue({ ...base, hasCv: false, dismissed: false, generation: null });
    fireEvent.click(screen.getByRole("button", { name: "Show the CV prompt on home again" }));
    await waitFor(() => expect(restorePrompt).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/show on your home page again/));
  });

  it("is not offered when the prompt is not dismissed", async () => {
    await renderLoaded();
    expect(screen.queryByRole("button", { name: "Show the CV prompt on home again" })).toBeNull();
  });
});

describe("restore skipped topics", () => {
  it("shows the button only when skippedCount > 0 and calls the action", async () => {
    await renderLoaded();
    expect(screen.queryByRole("button", { name: /Restore skipped topics/ })).toBeNull();
  });

  it("calls restoreSkippedCvTopics with the count shown", async () => {
    await renderLoaded({ ...base, skippedCount: 2 });
    fireEvent.click(screen.getByRole("button", { name: "Restore skipped topics (2)" }));
    await waitFor(() => expect(restoreSkipped).toHaveBeenCalledTimes(1));
  });
});

describe("delete dialog", () => {
  async function openDialog(view: JobReadyView = base) {
    await renderLoaded(view);
    fireEvent.click(screen.getByRole("button", { name: "Delete CV" }));
    return screen.getByRole("dialog", { name: "Delete your CV?" });
  }

  it("shows both choices with safe defaults and the keep-a-copy copy", async () => {
    const dialog = await openDialog();
    expect(screen.getByLabelText("Keep all generated topics")).toBeChecked();
    expect(screen.getByLabelText("Delete topics I haven't edited")).not.toBeChecked();
    const scrub = screen.getByLabelText("Also remove my CV text from past mock interviews");
    expect(scrub).not.toBeChecked();
    expect(dialog).toHaveTextContent("Past mock interviews keep a copy of your CV text.");
  });

  it("submits the defaults as { deleteTopics: false, scrubPastInterviews: false }", async () => {
    const dialog = await openDialog();
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete CV" }));
    });
    expect(del).toHaveBeenCalledWith({ deleteTopics: false, scrubPastInterviews: false });
  });

  it("passes the choices as made and explains what scrubbing does", async () => {
    const dialog = await openDialog();
    fireEvent.click(screen.getByLabelText("Delete topics I haven't edited"));
    fireEvent.click(screen.getByLabelText("Also remove my CV text from past mock interviews"));
    expect(dialog).toHaveTextContent(/cleared from all your past mock interviews/);
    expect(dialog).not.toHaveTextContent("Past mock interviews keep a copy of your CV text.");
    del.mockResolvedValue({ success: true, removedTopics: 3, keptTopics: 2, scrubbedSessions: 4 });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete CV" }));
    });
    expect(del).toHaveBeenCalledWith({ deleteTopics: true, scrubPastInterviews: true });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(screen.getByRole("status")).toHaveTextContent("3 topics removed, 2 kept");
    expect(screen.getByRole("status")).toHaveTextContent("4 past interviews");
  });

  const chooseDelete = async () => {
    await act(async () => {
      fireEvent.click(screen.getByLabelText("Delete topics I haven't edited"));
    });
  };
  const GENERIC = "Subtopics under them, and those subtopics' notes, are deleted too. This cannot be undone.";
  const RULE =
    "A topic is kept, with everything under it, if you changed its title, description or subject, moved it under another topic, or linked it. Older topics saved at any time are also kept. Notes directly on the removed topics are kept.";

  it("warns with counts only while the delete choice is selected", async () => {
    const dialog = await openDialog();
    expect(dialog).not.toHaveTextContent(/cannot be undone/);
    expect(getCounts).not.toHaveBeenCalled();
    await chooseDelete();
    expect(dialog).toHaveTextContent(
      "Removes 3 topics you haven't edited and keeps 5. Also deletes 2 subtopics under them and 4 notes on those subtopics. This cannot be undone."
    );
    expect(dialog).toHaveTextContent(RULE);
    fireEvent.click(screen.getByLabelText("Keep all generated topics"));
    expect(dialog).not.toHaveTextContent(/cannot be undone/);
  });

  it("uses singular forms and shows zeros as numbers", async () => {
    getCounts.mockResolvedValue({ success: true, topics: 1, kept: 0, subtopics: 1, notes: 0 });
    const dialog = await openDialog();
    await chooseDelete();
    expect(dialog).toHaveTextContent("Removes 1 topic you haven't edited and keeps 0.");
    expect(dialog).toHaveTextContent("Also deletes 1 subtopic under them and 0 notes on those subtopics.");
  });

  it("refetches on each selection without showing old numbers", async () => {
    const dialog = await openDialog();
    await chooseDelete();
    fireEvent.click(screen.getByLabelText("Keep all generated topics"));
    getCounts.mockReturnValue(new Promise(() => {}));
    await chooseDelete();
    expect(getCounts).toHaveBeenCalledTimes(2);
    expect(dialog).toHaveTextContent(GENERIC);
    expect(dialog).not.toHaveTextContent(/Also deletes|Removes \d/);
    expect(within(dialog).getByRole("button", { name: "Delete CV" })).toBeEnabled();
  });

  it.each([
    ["is refused", () => getCounts.mockResolvedValue({ success: false, error: "x" })],
    ["rejects", () => getCounts.mockRejectedValue(new Error("offline"))],
  ])("warns without numbers when the count request %s", async (_name, arrange) => {
    arrange();
    const dialog = await openDialog();
    await chooseDelete();
    expect(dialog).toHaveTextContent(GENERIC);
    expect(dialog).not.toHaveTextContent(/Also deletes/);
  });

  it("Cancel closes without calling the action", async () => {
    await openDialog();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(del).not.toHaveBeenCalled();
  });

  it("keeps the dialog open and shows the error when deleting fails", async () => {
    const dialog = await openDialog();
    del.mockResolvedValue({ success: false, error: "Failed to delete your CV. Please try again.", removedTopics: 0, keptTopics: 0, scrubbedSessions: 0 });
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete CV" }));
    });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Failed to delete your CV. Please try again.")).toBeInTheDocument();
  });

  it("moves focus to Cancel on open", async () => {
    await openDialog();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("closes on Escape and returns focus to the Delete CV trigger", async () => {
    await renderLoaded();
    const trigger = screen.getByRole("button", { name: "Delete CV" });
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
    expect(del).not.toHaveBeenCalled();
  });

  it("does not close on Escape while deleting", async () => {
    const dialog = await openDialog();
    let resolveDel: (v: unknown) => void = () => {};
    del.mockReturnValue(new Promise((r) => { resolveDel = r; }));
    await act(async () => {
      fireEvent.click(within(dialog).getByRole("button", { name: "Delete CV" }));
    });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.getByRole("dialog")).toBeInTheDocument();
    await act(async () => {
      resolveDel({ success: true, removedTopics: 0, keptTopics: 5, scrubbedSessions: 0 });
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("keeps Tab focus inside the dialog", async () => {
    const dialog = await openDialog();
    const confirm = within(dialog).getByRole("button", { name: "Delete CV" });
    confirm.focus();
    fireEvent.keyDown(document, { key: "Tab" });
    expect(within(dialog).getAllByRole("radio")[0]).toHaveFocus();
    fireEvent.keyDown(document, { key: "Tab", shiftKey: true });
    expect(confirm).toHaveFocus();
  });
});

describe("interview feedback toggle", () => {
  const feedbackFlags = () => ({
    jobReady: { cvOnboarding: true, interviewFeedback: true },
    topics: { enabled: true },
    interview: { enabled: true, progressTracking: true },
  });

  it("is a labelled, described checkbox that reflects the stored choice (default on)", async () => {
    flags = feedbackFlags();
    await renderLoaded();
    const box = screen.getByRole("checkbox", { name: "Add interview feedback to my CV topics" });
    expect(box).toBeChecked();
    expect(box).toHaveAccessibleDescription(/Adds dated feedback and tips from your mock interviews/);
    expect(box).toHaveAccessibleDescription(/Your own text is never changed/);
  });

  it("starts unchecked when the user opted out and persists a change", async () => {
    flags = feedbackFlags();
    await renderLoaded({ ...base, feedbackAppend: false });
    const box = screen.getByRole("checkbox", { name: "Add interview feedback to my CV topics" });
    expect(box).not.toBeChecked();
    fireEvent.click(box);
    await waitFor(() => expect(setAppend).toHaveBeenCalledWith(true));
    expect(box).toBeChecked();
  });

  it("reverts and tells the user when saving fails", async () => {
    flags = feedbackFlags();
    setAppend.mockResolvedValue({ success: false, error: "x" });
    await renderLoaded();
    const box = screen.getByRole("checkbox", { name: "Add interview feedback to my CV topics" });
    fireEvent.click(box);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Couldn't save that setting"));
    expect(box).toBeChecked();
  });

  it("is hidden when the flag or its dependencies are off", async () => {
    flags = { ...feedbackFlags(), jobReady: { cvOnboarding: true, interviewFeedback: false } };
    await renderLoaded();
    expect(screen.queryByRole("checkbox", { name: /interview feedback/i })).toBeNull();
  });

  it("the delete dialog says interview feedback is removed with unedited topics", async () => {
    flags = feedbackFlags();
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Delete CV" }));
    const dialog = screen.getByRole("dialog", { name: "Delete your CV?" });
    expect(within(dialog).getByText("Interview feedback added to those topics is removed with them.")).toBeInTheDocument();
  });

  it("the delete dialog omits that copy when the flag is off", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Delete CV" }));
    expect(screen.queryByText(/Interview feedback added to those topics/)).toBeNull();
  });
});

describe("AC-2.7 topic creation", () => {
  const running: JobReadyView = { ...base, generation: { status: "running", done: 3, total: 6, failed: 0 } };
  const hook = (state: object) =>
    mockHook.mockImplementation((initial: JobReadyView | null) => ({
      view: initial,
      phase: "idle",
      error: null,
      stalled: false,
      upload,
      retry,
      start: retry,
      ...state,
    }));

  it("shows progress and holds back Replace CV while a run is active", async () => {
    hook({ phase: "generating" });
    await renderLoaded(running);
    expect(screen.getByRole("status")).toHaveTextContent("Creating topics, 3 of 6");
    expect(screen.getByLabelText("Replace CV")).toBeDisabled();
  });

  it.each([
    ["an error", { error: "Server said no." }, "Server said no."],
    [
      "no progress",
      { stalled: true },
      "This is taking longer than expected. Try again to carry on from where it stopped.",
    ],
  ])("after %s says so, offers Try again and allows Replace CV", async (_name, state, text) => {
    hook(state);
    await renderLoaded(running);
    const alert = screen.getByRole("alert");
    expect(alert).toHaveTextContent(text);
    expect(alert).toHaveTextContent("3 of 6 topics created so far. They are saved.");
    expect(screen.queryByText(/Creating topics/)).toBeNull();
    fireEvent.click(within(alert).getByRole("button", { name: "Try again" }));
    expect(retry).toHaveBeenCalledTimes(1);
    const input = screen.getByLabelText("Replace CV");
    expect(input).toBeEnabled();
    const file = new File(["x"], "cv.pdf");
    fireEvent.change(input, { target: { files: [file] } });
    expect(upload).toHaveBeenCalledWith(file);
  });

  it("still shows an upload error next to the CV on file", async () => {
    hook({ error: "That file is too large (max 5 MB)." });
    await renderLoaded();
    expect(screen.getByRole("alert")).toHaveTextContent("too large");
    expect(screen.getByText("5 topics created from your CV.")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
  });
});

it("links to the privacy page under the upload controls while published", async () => {
  render(<PrivacyLinkProvider published><CvSection /></PrivacyLinkProvider>);
  expect(await screen.findByRole("link", { name: "How denotes handles your data (opens in a new tab)" })).toHaveAttribute("target", "_blank");
});
