import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import JobReadyCard from "../JobReadyCard";
import { dismissCvPrompt } from "@/app/job-ready-actions";
import type { JobReadyView } from "@/lib/jobReady/types";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
jest.mock("@/app/job-ready-actions", () => ({ dismissCvPrompt: jest.fn() }));

const mockHook = jest.fn();
jest.mock("../useCvUpload", () => ({ useCvUpload: (...a: unknown[]) => mockHook(...a) }));

const dismiss = dismissCvPrompt as jest.Mock;
const upload = jest.fn();
const retry = jest.fn();
const start = jest.fn();

const base: JobReadyView = {
  enabled: true,
  aiConfigured: true,
  hasCv: false,
  dismissed: false,
  skippedCount: 0,
  generation: null,
  feedbackAppend: true,
};

function hookState(over: Partial<{ phase: string; error: string | null; view: JobReadyView | null }> = {}) {
  mockHook.mockImplementation((initial: JobReadyView | null) => ({
    view: over.view !== undefined ? over.view : initial,
    phase: over.phase ?? "idle",
    error: over.error ?? null,
    upload,
    retry,
    start,
  }));
}

function Harness({ view, status = "ready" }: { view: JobReadyView; status?: "ready" | "loading" | "error" | "idle" }) {
  const [data, setData] = useState(view);
  return <JobReadyCard source={{ status, data }} setView={setData} />;
}

beforeEach(() => {
  flags = { jobReady: { cvOnboarding: true }, topics: { enabled: true } };
  jest.clearAllMocks();
  dismiss.mockResolvedValue({ success: true });
  hookState();
});

describe("states", () => {
  it("no CV: shows the upload prompt with a labelled input and a dismiss button", () => {
    render(<Harness view={base} />);
    expect(screen.getByRole("heading", { name: "Get job ready: upload your CV" })).toBeInTheDocument();
    expect(screen.getByLabelText("Upload CV (PDF or DOCX, up to 5 MB)")).toHaveAttribute("type", "file");
    expect(screen.getByRole("button", { name: "Dismiss CV prompt" })).toBeInTheDocument();
  });

  it("uploads the chosen file through the hook", () => {
    render(<Harness view={base} />);
    const file = new File(["x"], "cv.pdf", { type: "application/pdf" });
    fireEvent.change(screen.getByLabelText(/Upload CV/), { target: { files: [file] } });
    expect(upload).toHaveBeenCalledWith(file);
  });

  it("shows an inline upload error linked to the input", () => {
    hookState({ error: "Only PDF or DOCX files are supported." });
    render(<Harness view={base} />);
    const input = screen.getByLabelText(/Upload CV/);
    expect(screen.getByRole("alert")).toHaveTextContent("Only PDF or DOCX");
    expect(input).toHaveAttribute("aria-describedby", "job-ready-error");
  });

  it("CV stored without topics: offers to turn it into topics", () => {
    render(<Harness view={{ ...base, hasCv: true, fileName: "cv.pdf" }} />);
    expect(screen.getByRole("heading", { name: "Turn your CV into study topics" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Create topics" }));
    expect(start).toHaveBeenCalled();
    expect(screen.queryByText(/upload your CV/i)).toBeNull();
  });

  it("working: progressbar values, text and a polite live region", () => {
    render(<Harness view={{ ...base, hasCv: true, generation: { status: "running", done: 4, total: 10, failed: 0 } }} />);
    const bar = screen.getByRole("progressbar");
    expect(bar).toHaveAttribute("aria-valuenow", "4");
    expect(bar).toHaveAttribute("aria-valuemin", "0");
    expect(bar).toHaveAttribute("aria-valuemax", "10");
    expect(screen.getAllByText("Creating topics, 4 of 10").length).toBeGreaterThan(0);
    const live = screen.getByRole("status");
    expect(live).toHaveAttribute("aria-live", "polite");
    expect(live).toHaveTextContent("Creating topics, 4 of 10");
  });

  it("uploading shows an indeterminate progressbar", () => {
    hookState({ phase: "uploading" });
    render(<Harness view={base} />);
    expect(screen.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
  });

  it("partial: keeps what finished, alerts, and focuses Try again which resumes", () => {
    render(<Harness view={{ ...base, hasCv: true, generation: { status: "partial", done: 6, total: 10, failed: 4 } }} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Created 6 of 10 topics. 4 didn't finish.");
    const btn = screen.getByRole("button", { name: "Try again" });
    expect(btn).toHaveFocus();
    fireEvent.click(btn);
    expect(retry).toHaveBeenCalled();
  });

  it("plan failed: CV saved message and Try again", () => {
    render(<Harness view={{ ...base, hasCv: true, generation: { status: "plan_failed", done: 0, total: 0, failed: 0 } }} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/saved your CV/);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  it("done: compact summary with count, link and Replace CV, and no invented numbers", () => {
    const { container } = render(<Harness view={{ ...base, hasCv: true, generation: { status: "done", done: 9, total: 10, failed: 0 } }} />);
    expect(screen.getByRole("heading", { name: "CV topics ready" })).toBeInTheDocument();
    expect(screen.getByText(/9 topics in From my CV/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open topics" })).toHaveAttribute("href", "/topics");
    expect(screen.getByLabelText("Replace CV")).toHaveAttribute("type", "file");
    expect(container.textContent).not.toMatch(/%|score|ready to|readiness/i);
    expect(screen.queryByRole("progressbar")).toBeNull();
  });
});

describe("visibility", () => {
  it("dismiss calls the action and the card disappears", async () => {
    render(<Harness view={base} />);
    fireEvent.click(screen.getByRole("button", { name: "Dismiss CV prompt" }));
    await waitFor(() => expect(screen.queryByRole("heading")).toBeNull());
    expect(dismiss).toHaveBeenCalledTimes(1);
  });

  it("keeps the card and shows an error when dismissing fails", async () => {
    dismiss.mockResolvedValue({ success: false });
    render(<Harness view={base} />);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Dismiss CV prompt" }));
    });
    expect(screen.getByRole("heading", { name: "Get job ready: upload your CV" })).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(/dismiss/);
  });

  it("renders nothing when already dismissed", () => {
    const { container } = render(<Harness view={{ ...base, dismissed: true }} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("renders nothing when the flag is off or topics are off", () => {
    flags = { jobReady: { cvOnboarding: false }, topics: { enabled: true } };
    const { container, unmount } = render(<Harness view={base} />);
    expect(container).toBeEmptyDOMElement();
    unmount();
    flags = { jobReady: { cvOnboarding: true }, topics: { enabled: false } };
    const second = render(<Harness view={base} />);
    expect(second.container).toBeEmptyDOMElement();
  });

  it("renders nothing when the view is disabled, AI is unconfigured, or the fetch failed", () => {
    expect(render(<Harness view={{ ...base, aiConfigured: false }} />).container).toBeEmptyDOMElement();
    expect(render(<Harness view={{ ...base, enabled: false }} />).container).toBeEmptyDOMElement();
    expect(render(<Harness view={base} status="error" />).container).toBeEmptyDOMElement();
  });

  it("shows a skeleton while loading", () => {
    render(<Harness view={base} status="loading" />);
    expect(screen.getByTestId("job-ready-skeleton")).toHaveAttribute("aria-busy", "true");
  });
});

describe("done state with the readiness summary", () => {
  const doneView: JobReadyView = {
    ...base,
    hasCv: true,
    generation: { status: "done", done: 5, total: 5, failed: 0 },
  };
  const readinessData = {
    enabled: true,
    totalCvTopics: 5,
    coveredCount: 1,
    weakCount: 1,
    averageScore: 4,
    topics: [],
    nextToRevise: [{ topicId: "t1", title: "React", averageScore: 4, reason: "weak" as const }],
    hasInterviewData: true,
  };

  function Card({ readiness }: { readiness?: { status: "ready" | "loading" | "error" | "idle"; data: typeof readinessData; reload: () => void } }) {
    const [data, setData] = useState(doneView);
    return <JobReadyCard source={{ status: "ready", data }} setView={setData} readiness={readiness} />;
  }

  beforeEach(() => {
    flags = {
      jobReady: { cvOnboarding: true, readinessSummary: true },
      topics: { enabled: true },
      interview: { enabled: true, progressTracking: true },
    };
  });

  it("renders How job-ready am I? instead of CV topics ready", () => {
    render(<Card readiness={{ status: "ready", data: readinessData, reload: jest.fn() }} />);
    expect(screen.getByRole("heading", { name: "How job-ready am I?" })).toBeInTheDocument();
    expect(screen.queryByText("CV topics ready")).toBeNull();
    expect(screen.getByText("Replace CV")).toBeInTheDocument();
  });

  it("shows the skeleton while readiness loads and an inline retry on failure", () => {
    const { unmount } = render(<Card readiness={{ status: "loading", data: readinessData, reload: jest.fn() }} />);
    expect(screen.getByTestId("readiness-skeleton")).toBeInTheDocument();
    unmount();
    const reload = jest.fn();
    render(<Card readiness={{ status: "error", data: readinessData, reload }} />);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(reload).toHaveBeenCalled();
  });

  it("keeps the Phase 1 state when the flag is off, without readiness data, or with no CV topics", () => {
    flags.jobReady.readinessSummary = false;
    const { unmount } = render(<Card readiness={{ status: "ready", data: readinessData, reload: jest.fn() }} />);
    expect(screen.getByRole("heading", { name: "CV topics ready" })).toBeInTheDocument();
    unmount();

    flags.jobReady.readinessSummary = true;
    const second = render(<Card />);
    expect(screen.getByRole("heading", { name: "CV topics ready" })).toBeInTheDocument();
    second.unmount();

    render(<Card readiness={{ status: "ready", data: { ...readinessData, totalCvTopics: 0 }, reload: jest.fn() }} />);
    expect(screen.getByRole("heading", { name: "CV topics ready" })).toBeInTheDocument();
  });

  it("keeps the Phase 1 state when interview or progress tracking is off", () => {
    flags.interview.enabled = false;
    render(<Card readiness={{ status: "ready", data: readinessData, reload: jest.fn() }} />);
    expect(screen.getByRole("heading", { name: "CV topics ready" })).toBeInTheDocument();
  });

  it("leaves non-done states untouched", () => {
    function Partial() {
      const [data, setData] = useState<JobReadyView>({ ...doneView, generation: { status: "partial", done: 2, total: 5, failed: 3 } });
      return (
        <JobReadyCard
          source={{ status: "ready", data }}
          setView={setData}
          readiness={{ status: "ready", data: readinessData, reload: jest.fn() }}
        />
      );
    }
    render(<Partial />);
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
    expect(screen.queryByText("How job-ready am I?")).toBeNull();
  });
});
