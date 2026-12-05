import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import JobReadyCard from "../JobReadyCard";
import ShareReportCardButton from "../ShareReportCardButton";
import type { JobReadyView } from "@/lib/jobReady/types";
import type { TrendPoint } from "@/lib/interview/progress";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
jest.mock("@/app/job-ready-actions", () => ({ dismissCvPrompt: jest.fn() }));
jest.mock("../useCvUpload", () => ({
  useCvUpload: (initial: JobReadyView | null) => ({ view: initial, phase: "idle", error: null, upload: jest.fn(), retry: jest.fn(), start: jest.fn() }),
}));
jest.mock("@/app/report-card-actions", () => ({
  getMyReportCardState: jest.fn(async () => ({ shared: false })),
  shareReportCard: jest.fn(),
  stopSharingReportCard: jest.fn(),
}));

const view: JobReadyView = {
  enabled: true,
  aiConfigured: true,
  hasCv: true,
  dismissed: false,
  skippedCount: 0,
  generation: { status: "done", total: 3, done: 3, failed: 0 } as JobReadyView["generation"],
  feedbackAppend: true,
};
const readiness = {
  status: "ready" as const,
  reload: jest.fn(),
  data: { enabled: true, totalCvTopics: 3, coveredCount: 0, weakCount: 0, averageScore: null, topics: [], nextToRevise: [], hasInterviewData: false },
};
const trend = (scores: number[]): TrendPoint[] =>
  scores.map((score, i) => ({ sessionId: `s${i}`, role: "R", difficulty: "Medium", score, completedAt: new Date(Date.UTC(2026, 0, 1 + i)).toISOString() }));

function card(status: "ready" | "loading" | "error", scores: number[]) {
  return (
    <JobReadyCard
      source={{ status: "ready", data: view }}
      setView={jest.fn()}
      readiness={readiness}
      verdict={{ status, trend: trend(scores), reload: jest.fn() }}
    />
  );
}

beforeEach(() => {
  flags = {
    jobReady: { cvOnboarding: true, readinessSummary: true, reportCard: true },
    topics: { enabled: true },
    interview: { enabled: true, progressTracking: true, jobReadyVerdict: true },
  };
});

describe("Share button visibility on JobReadyCard", () => {
  it("shows for a ready verdict", () => {
    render(card("ready", [8, 8, 9, 9, 8]));
    expect(screen.getByRole("button", { name: "Share my report card" })).toBeInTheDocument();
  });
  it.each([
    ["not-ready", "ready", [7, 7, 7, 7, 7]],
    ["insufficient", "ready", [9, 9]],
    ["loading", "loading", [9, 9, 9, 9, 9]],
    ["error", "error", [9, 9, 9, 9, 9]],
  ] as const)("is absent for %s", (_n, status, scores) => {
    render(card(status, [...scores]));
    expect(screen.queryByRole("button", { name: "Share my report card" })).toBeNull();
  });
  it("is absent when the flag is off", () => {
    flags.jobReady.reportCard = false;
    render(card("ready", [8, 8, 9, 9, 8]));
    expect(screen.queryByRole("button", { name: "Share my report card" })).toBeNull();
  });
});

describe("ShareReportCardButton", () => {
  it("opens the dialog and returns focus on Escape", async () => {
    jest.useFakeTimers();
    render(<ShareReportCardButton />);
    const trigger = screen.getByRole("button", { name: "Share my report card" });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole("dialog", { name: "Share my report card" })).toBeInTheDocument();
    await act(async () => {});
    fireEvent.keyDown(screen.getByRole("dialog"), { key: "Escape" });
    act(() => {
      jest.runAllTimers();
    });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(trigger).toHaveFocus();
    jest.useRealTimers();
  });
});
