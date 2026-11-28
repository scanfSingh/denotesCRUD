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

beforeEach(() => jest.resetAllMocks());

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
