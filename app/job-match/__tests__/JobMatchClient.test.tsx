import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import JobMatchClient from "../JobMatchClient";
import type { JobMatchSummary } from "@/lib/jobMatch/types";

const flags = { jobMatch: { enabled: true }, interview: { enabled: true } };
jest.mock("@/app/components/FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
jest.mock("next/link", () => ({
  __esModule: true,
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
const analyzeJobDescription = jest.fn();
const addJobMatchGapsAsTopics = jest.fn();
jest.mock("@/app/job-match-actions", () => ({
  analyzeJobDescription: (...a: unknown[]) => analyzeJobDescription(...a),
  addJobMatchGapsAsTopics: (...a: unknown[]) => addJobMatchGapsAsTopics(...a),
}));

const summary: JobMatchSummary = {
  role: "Backend Engineer",
  level: "senior",
  requiredSkills: ["Node", "Kafka", "SQL"],
  matched: [{ skill: "Node", source: "cv" }],
  gaps: [
    { skill: "Kafka", reason: "missing" },
    { skill: "SQL", reason: "weak", averageScore: 4 },
  ],
  plan: ["Learn Kafka basics"],
  createdAt: "2026-12-06T00:00:00.000Z",
};

beforeEach(() => {
  jest.clearAllMocks();
  flags.jobMatch.enabled = true;
  flags.interview.enabled = true;
});

describe("JobMatchClient", () => {
  it("shows a turned-off state when the flag is off", () => {
    flags.jobMatch.enabled = false;
    render(<JobMatchClient initial={null} />);
    expect(screen.getByRole("status")).toHaveTextContent(/turned off/i);
    expect(screen.queryByLabelText("Job description")).toBeNull();
  });

  it("has a labelled textarea, a live count and blocks short input without calling the action", () => {
    render(<JobMatchClient initial={null} />);
    const ta = screen.getByLabelText("Job description");
    fireEvent.change(ta, { target: { value: "too short" } });
    expect(screen.getByText(/9 \/ 8000 characters/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Analyze job description" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/at least 200/);
    expect(analyzeJobDescription).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Analyze job description" }).className).toContain("min-h-11");
  });

  it("blocks over-long input", () => {
    render(<JobMatchClient initial={null} />);
    fireEvent.change(screen.getByLabelText("Job description"), { target: { value: "a".repeat(8001) } });
    fireEvent.click(screen.getByRole("button", { name: "Analyze job description" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/too long/);
    expect(analyzeJobDescription).not.toHaveBeenCalled();
  });

  it("submits a valid description and renders results", async () => {
    analyzeJobDescription.mockResolvedValue({ success: true, result: summary });
    render(<JobMatchClient initial={null} />);
    fireEvent.change(screen.getByLabelText("Job description"), { target: { value: "a".repeat(250) } });
    fireEvent.click(screen.getByRole("button", { name: "Analyze job description" }));
    await waitFor(() => expect(screen.getByText("Backend Engineer")).toBeInTheDocument());
    expect(analyzeJobDescription).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("heading", { name: "Matched skills" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Gaps" })).toBeInTheDocument();
    expect(screen.getByText(/weak, interview average 4/)).toBeInTheDocument();
    expect(screen.getByText("Learn Kafka basics")).toBeInTheDocument();
  });

  it("shows server errors in an alert", async () => {
    analyzeJobDescription.mockResolvedValue({ success: false, error: "You've reached today's limit", code: "AI_LIMIT_REACHED" });
    render(<JobMatchClient initial={null} />);
    fireEvent.change(screen.getByLabelText("Job description"), { target: { value: "a".repeat(250) } });
    fireEvent.click(screen.getByRole("button", { name: "Analyze job description" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/today's limit/));
  });

  it("links to the mock interview with role and skills, only when interview is on", () => {
    const { rerender } = render(<JobMatchClient initial={summary} />);
    const link = screen.getByRole("link", { name: "Start a mock interview for this role" });
    const href = link.getAttribute("href") as string;
    expect(href.startsWith("/mock-interview?")).toBe(true);
    const params = new URLSearchParams(href.split("?")[1]);
    expect(params.get("role")).toBe("Backend Engineer");
    expect(params.get("skills")).toContain("Kafka");
    flags.interview.enabled = false;
    rerender(<JobMatchClient initial={summary} />);
    expect(screen.queryByRole("link", { name: /mock interview/i })).toBeNull();
  });

  it("adds gaps as topics and reports the count; disabled with no gaps", async () => {
    addJobMatchGapsAsTopics.mockResolvedValue({ success: true, added: 2, skipped: 0 });
    render(<JobMatchClient initial={summary} />);
    const btn = screen.getByRole("button", { name: "Add gaps as topics" });
    expect(btn.className).toContain("min-h-11");
    fireEvent.click(btn);
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Added 2 topics."));
    cleanup();
    render(<JobMatchClient initial={{ ...summary, gaps: [] }} />);
    expect(screen.getByRole("button", { name: "Add gaps as topics" })).toBeDisabled();
  });
});
