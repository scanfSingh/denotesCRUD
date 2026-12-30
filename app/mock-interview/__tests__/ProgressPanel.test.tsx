import React from "react";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

jest.mock("../../interview-progress-actions", () => ({
  getMyInterviewProgress: jest.fn(),
  getMyRevisionTip: jest.fn(),
}));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: React.ReactNode }) => <a href={href}>{children}</a>,
}));

let flags: { interview: Record<string, boolean> };
jest.mock("../../components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

import * as progressActions from "../../interview-progress-actions";
import ProgressPanel from "../ProgressPanel";

const a = progressActions as unknown as Record<string, jest.Mock>;

const view = {
  trend: [
    { sessionId: "1", role: "Dev", difficulty: "easy", score: 4, completedAt: "2025-01-01T00:00:00Z" },
    { sessionId: "2", role: "Dev", difficulty: "easy", score: 8, completedAt: "2025-02-01T00:00:00Z" },
  ],
  topics: [
    { topic: "Docker", averageScore: 3, answerCount: 2, weakCount: 2 },
    { topic: "SQL", averageScore: 9, answerCount: 1, weakCount: 0 },
  ],
  suggestions: [
    { topic: "Docker", averageScore: 3, weakCount: 2 },
    { topic: "React", averageScore: 4, weakCount: 1, matchedTopic: { id: "t1", title: "React" } },
  ],
  hasAnswerData: true,
};

beforeEach(() => {
  jest.resetAllMocks();
  flags = { interview: { enabled: true, progressTracking: true, jobReadyVerdict: false } };
});

const pts = (scores: number[]) =>
  scores.map((score, i) => ({
    sessionId: `v${i}`,
    role: "Dev",
    difficulty: "easy",
    score,
    completedAt: new Date(Date.UTC(2025, 0, 1 + i)).toISOString(),
  }));

describe("ProgressPanel job ready verdict", () => {
  beforeEach(() => {
    flags.interview.jobReadyVerdict = true;
  });

  it("renders the verdict as the first block, before Score trend", async () => {
    a.getMyInterviewProgress.mockResolvedValue({ ...view, trend: pts([9, 9, 9, 9, 9]) });
    render(<ProgressPanel />);
    const verdict = await screen.findByRole("heading", { level: 2, name: "Job ready check" });
    const trend = screen.getByRole("heading", { name: "Score trend" });
    expect(verdict.compareDocumentPosition(trend) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByText("Job ready")).toBeInTheDocument();
    const firstSection = document.querySelector("section");
    expect(firstSection).toContainElement(verdict);
  });

  it("shows not ready for a low average and insufficient for fewer than 5", async () => {
    a.getMyInterviewProgress.mockResolvedValue({ ...view, trend: pts([5, 5, 5, 5, 5]) });
    const { unmount } = render(<ProgressPanel />);
    expect(await screen.findByText("Not job ready yet")).toBeInTheDocument();
    unmount();
    a.getMyInterviewProgress.mockResolvedValue({ ...view, trend: pts([9, 9]) });
    render(<ProgressPanel />);
    expect(await screen.findByText(/\(2 of 5 done\)/)).toBeInTheDocument();
  });

  it("with an empty trend but answer data shows 0 of 5", async () => {
    a.getMyInterviewProgress.mockResolvedValue({ ...view, trend: [] });
    render(<ProgressPanel />);
    expect(await screen.findByText(/\(0 of 5 done\)/)).toBeInTheDocument();
  });

  it("keeps the existing empty state when there is nothing", async () => {
    a.getMyInterviewProgress.mockResolvedValue({ trend: [], topics: [], suggestions: [], hasAnswerData: false });
    render(<ProgressPanel />);
    expect(await screen.findByText(/no progress yet/i)).toBeInTheDocument();
    expect(screen.queryByText("Job ready check")).toBeNull();
  });

  it("keeps its own loading and error text", async () => {
    a.getMyInterviewProgress.mockReturnValue(new Promise(() => {}));
    const { unmount } = render(<ProgressPanel />);
    expect(screen.getByText("Loading progress...")).toBeInTheDocument();
    expect(screen.queryByText("Job ready check")).toBeNull();
    unmount();
    a.getMyInterviewProgress.mockRejectedValue(new Error("x"));
    render(<ProgressPanel />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your progress.");
  });

  it.each([
    ["flag off", () => (flags.interview.jobReadyVerdict = false)],
    ["interview.enabled off", () => (flags.interview.enabled = false)],
    ["progressTracking off", () => (flags.interview.progressTracking = false)],
  ])("renders no verdict with %s", async (_n, off) => {
    off();
    a.getMyInterviewProgress.mockResolvedValue({ ...view, trend: pts([9, 9, 9, 9, 9]) });
    render(<ProgressPanel />);
    await screen.findByRole("heading", { name: "Score trend" });
    expect(screen.queryByText("Job ready check")).toBeNull();
    expect(screen.queryByRole("img", { name: /interview scores/i })).toBeNull();
  });
});

describe("ProgressPanel", () => {
  it("renders trend scores in order, topics weakest first, and links only matched topics", async () => {
    a.getMyInterviewProgress.mockResolvedValue(view);
    render(<ProgressPanel />);
    await screen.findByText("4/10");
    const text = document.body.textContent ?? "";
    expect(text.indexOf("4/10")).toBeLessThan(text.indexOf("8/10"));
    expect(text.indexOf("Docker")).toBeLessThan(text.indexOf("SQL"));
    expect(screen.getByText(/3\.0\/10 avg · 2 answers/)).toBeInTheDocument();
    const links = screen.getAllByRole("link");
    expect(links).toHaveLength(1);
    expect(links[0]).toHaveAttribute("href", "/topics?mode=view&topicId=t1");
  });

  it("shows a tip on success and an inline error on failure", async () => {
    a.getMyInterviewProgress.mockResolvedValue(view);
    a.getMyRevisionTip.mockImplementation(async (t: string) =>
      t === "Docker" ? { success: true, tip: "Practise containers" } : { success: false, error: "Provider down" }
    );
    const user = userEvent.setup();
    render(<ProgressPanel />);
    await user.click(await screen.findByRole("button", { name: /get a tip for docker/i }));
    expect(await screen.findByText("Practise containers")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /get a tip for react/i }));
    expect(await screen.findByText("Provider down")).toBeInTheDocument();
    expect(screen.getByText("Practise containers")).toBeInTheDocument();
    expect(screen.getByText("8/10")).toBeInTheDocument();
  });

  it("shows a general text when the reply is lost", async () => {
    a.getMyInterviewProgress.mockResolvedValue(view);
    a.getMyRevisionTip.mockRejectedValue(new Error("An unexpected response was received from the server."));
    const user = userEvent.setup();
    render(<ProgressPanel />);
    await user.click(await screen.findByRole("button", { name: /get a tip for docker/i }));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "We couldn't create this tip just now. Please try again in a few minutes."
    );
  });

  it("shows the empty state with no tip buttons", async () => {
    a.getMyInterviewProgress.mockResolvedValue({ trend: [], topics: [], suggestions: [], hasAnswerData: false });
    render(<ProgressPanel />);
    expect(await screen.findByText(/no progress yet/i)).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does not fetch until active", async () => {
    a.getMyInterviewProgress.mockResolvedValue(view);
    const { rerender } = render(<ProgressPanel active={false} />);
    expect(a.getMyInterviewProgress).not.toHaveBeenCalled();
    rerender(<ProgressPanel active />);
    await waitFor(() => expect(a.getMyInterviewProgress).toHaveBeenCalledTimes(1));
  });
});
