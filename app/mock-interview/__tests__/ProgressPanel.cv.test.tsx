import React from "react";
import { render, screen, within } from "@testing-library/react";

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

const cvStat = (over: Record<string, unknown>) => ({
  cvKey: "react",
  topicId: "t1",
  title: "React",
  averageScore: null,
  answerCount: 0,
  weakCount: 0,
  weak: false,
  ...over,
});

const base = {
  trend: [{ sessionId: "1", role: "Dev", difficulty: "easy", score: 5, completedAt: "2025-01-01T00:00:00Z" }],
  topics: [
    { topic: "React", averageScore: 3, answerCount: 2, weakCount: 2 },
    { topic: "Docker", averageScore: 8, answerCount: 1, weakCount: 0 },
  ],
  suggestions: [{ topic: "React", averageScore: 3, weakCount: 2 }],
  hasAnswerData: true,
};

const withCv = {
  ...base,
  cvTopics: [
    cvStat({ title: "React", cvKey: "react", averageScore: 3, answerCount: 2, weakCount: 2, weak: true }),
    cvStat({ title: "SQL", cvKey: "sql", topicId: "t2", averageScore: 8.5, answerCount: 1 }),
    cvStat({ title: "Go", cvKey: "go", topicId: "t3" }),
  ],
  otherTopics: [{ topic: "Docker", averageScore: 8, answerCount: 1, weakCount: 0 }],
};

beforeEach(() => jest.resetAllMocks());

describe("ProgressPanel with CV skills", () => {
  it("lists every CV topic with score, count and a text status, including Not practised yet", async () => {
    a.getMyInterviewProgress.mockResolvedValue(withCv);
    render(<ProgressPanel />);
    const section = (await screen.findByRole("heading", { name: "Your CV skills" })).closest("section") as HTMLElement;
    const items = within(section).getAllByRole("listitem");
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("React");
    expect(items[0]).toHaveTextContent("3.0/10 avg · 2 answers · Needs work");
    expect(items[1]).toHaveTextContent("8.5/10 avg · 1 answer · On track");
    expect(items[2]).toHaveTextContent("Go");
    expect(items[2]).toHaveTextContent("Not practised yet");
    expect(items[2]).not.toHaveTextContent("/10");
  });

  it("shows non-CV topics under Other topics and keeps trend and Revise next", async () => {
    a.getMyInterviewProgress.mockResolvedValue(withCv);
    render(<ProgressPanel />);
    await screen.findByRole("heading", { name: "Your CV skills" });
    const other = screen.getByRole("heading", { name: "Other topics" }).closest("section") as HTMLElement;
    expect(within(other).getByText("Docker")).toBeInTheDocument();
    expect(within(other).queryByText("SQL")).toBeNull();
    expect(screen.queryByRole("heading", { name: "By topic" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Score trend" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Revise next" })).toBeInTheDocument();
    expect(screen.getByText("5/10")).toBeInTheDocument();
  });

  it("is unchanged when the view has no CV data (flag off or no CV topics)", async () => {
    a.getMyInterviewProgress.mockResolvedValue(base);
    const { unmount } = render(<ProgressPanel />);
    await screen.findByRole("heading", { name: "By topic" });
    expect(screen.queryByRole("heading", { name: "Your CV skills" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Other topics" })).toBeNull();
    unmount();

    a.getMyInterviewProgress.mockResolvedValue({ ...base, cvTopics: [], otherTopics: [] });
    render(<ProgressPanel />);
    await screen.findByRole("heading", { name: "By topic" });
    expect(screen.queryByRole("heading", { name: "Your CV skills" })).toBeNull();
  });

  it("says so when every answer maps to a CV topic", async () => {
    a.getMyInterviewProgress.mockResolvedValue({ ...withCv, otherTopics: [] });
    render(<ProgressPanel />);
    await screen.findByRole("heading", { name: "Other topics" });
    expect(screen.getByText("No answers outside your CV skills.")).toBeInTheDocument();
  });

  it("never uses text-slate-500 in the new section", async () => {
    a.getMyInterviewProgress.mockResolvedValue(withCv);
    render(<ProgressPanel />);
    const section = (await screen.findByRole("heading", { name: "Your CV skills" })).closest("section") as HTMLElement;
    expect(section.innerHTML).not.toContain("text-slate-500");
  });
});
