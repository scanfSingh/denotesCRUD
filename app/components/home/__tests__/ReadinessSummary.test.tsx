import { fireEvent, render, screen } from "@testing-library/react";
import ReadinessSummary from "../ReadinessSummary";
import type { ReadinessView } from "@/lib/jobReady/readiness";

const stat = (over: Partial<ReadinessView["topics"][number]> = {}) => ({
  cvKey: "react",
  topicId: "t1",
  title: "React",
  averageScore: null,
  answerCount: 0,
  weakCount: 0,
  weak: false,
  ...over,
});

const withData: ReadinessView = {
  enabled: true,
  totalCvTopics: 8,
  coveredCount: 2,
  weakCount: 3,
  averageScore: 6.4,
  topics: [stat()],
  nextToRevise: [
    { topicId: "t9", title: "SQL", averageScore: 3.5, reason: "weak" },
    { topicId: "t8", title: "Docker", averageScore: null, reason: "not-practised" },
  ],
  hasInterviewData: true,
};
const empty: ReadinessView = {
  ...withData,
  coveredCount: 0,
  weakCount: 0,
  averageScore: null,
  nextToRevise: [{ topicId: "t1", title: "React", averageScore: null, reason: "not-practised" }],
  hasInterviewData: false,
};

function renderIt(over: Partial<React.ComponentProps<typeof ReadinessSummary>> = {}) {
  const onRetry = jest.fn();
  const utils = render(
    <ReadinessSummary
      status="ready"
      data={withData}
      onRetry={onRetry}
      interviewEnabled
      topicsCount={8}
      replaceControl={<button type="button">Replace CV</button>}
      {...over}
    />
  );
  return { ...utils, onRetry };
}

describe("ReadinessSummary", () => {
  it("shows the heading, the three stats with text labels and the topics count", () => {
    renderIt();
    expect(screen.getByRole("heading", { name: "How job-ready am I?" })).toBeInTheDocument();
    expect(screen.getByText("8 topics in From my CV.")).toBeInTheDocument();
    expect(screen.getByText("Covered").nextSibling).toHaveTextContent("2 of 8");
    expect(screen.getByText("Average").nextSibling).toHaveTextContent("6.4 / 10");
    expect(screen.getByText("Below target").nextSibling).toHaveTextContent("3");
  });

  it("links revise-next topics to the topic view, weak first with the score and not practised labelled", () => {
    renderIt();
    const sql = screen.getByRole("link", { name: /SQL/ });
    expect(sql).toHaveAttribute("href", "/topics?mode=view&topicId=t9");
    expect(sql).toHaveTextContent("Needs work · 3.5");
    const docker = screen.getByRole("link", { name: /Docker/ });
    expect(docker).toHaveAttribute("href", "/topics?mode=view&topicId=t8");
    expect(docker).toHaveTextContent("Not practised yet");
    expect(sql.compareDocumentPosition(docker) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("shows the CTA to /mock-interview, and hides it when the interview is off", () => {
    const { unmount } = renderIt();
    expect(screen.getByRole("link", { name: "Practise in a mock interview" })).toHaveAttribute("href", "/mock-interview");
    unmount();
    renderIt({ interviewEnabled: false });
    expect(screen.queryByRole("link", { name: "Practise in a mock interview" })).toBeNull();
  });

  it("keeps Replace CV and the topics link", () => {
    renderIt();
    expect(screen.getByRole("button", { name: "Replace CV" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Open topics" })).toHaveAttribute("href", "/topics");
  });

  it("with no answers shows 0 of N and no averages or invented numbers", () => {
    renderIt({ data: empty });
    expect(screen.getByText(/Complete a mock interview to see your readiness/)).toBeInTheDocument();
    expect(screen.getByText(/0 of 8 topics covered/)).toBeInTheDocument();
    expect(screen.queryByText("Average")).toBeNull();
    expect(screen.queryByText(/\/ 10/)).toBeNull();
    expect(screen.queryByText("Below target")).toBeNull();
    expect(screen.getByRole("link", { name: /React/ })).toHaveTextContent("Not practised yet");
  });

  it("AC-2.3 shows visible text and a skeleton while loading (idle counts as loading)", () => {
    const { unmount } = renderIt({ status: "loading" });
    expect(screen.getByText("Preparing your readiness summary...")).not.toHaveClass("sr-only");
    expect(screen.getByTestId("readiness-skeleton")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "How job-ready am I?" })).toBeInTheDocument();
    unmount();
    renderIt({ status: "idle" });
    expect(screen.getByTestId("readiness-skeleton")).toBeInTheDocument();
  });

  it("shows an inline error with Retry and keeps Replace CV", () => {
    const { onRetry } = renderIt({ status: "error" });
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load your readiness summary.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Replace CV" })).toBeInTheDocument();
  });

  it("never uses text-slate-500 and keeps 44px targets on the CTA", () => {
    const { container } = renderIt();
    expect(container.innerHTML).not.toContain("text-slate-500");
    expect(screen.getByRole("link", { name: "Practise in a mock interview" }).className).toContain("min-h-11");
  });
});

describe("ReadinessSummary verdict", () => {
  const pts = (scores: number[]) =>
    scores.map((score, i) => ({
      sessionId: `v${i}`,
      role: "Dev",
      difficulty: "mid",
      score,
      completedAt: new Date(Date.UTC(2025, 0, 1 + i)).toISOString(),
    }));
  const verdict = (status: "ready" | "loading" | "error" | "idle", scores: number[], reload = jest.fn()) => ({
    status,
    trend: pts(scores),
    reload,
  });

  it("renders nothing extra without the verdict prop", () => {
    renderIt();
    expect(screen.queryByText("Job ready check")).toBeNull();
  });

  it("shows ready, not-ready and insufficient above the CV tiles", () => {
    const { unmount } = renderIt({ verdict: verdict("ready", [9, 9, 9, 9, 9]) });
    expect(screen.getByRole("heading", { level: 3, name: "Job ready check" })).toBeInTheDocument();
    expect(screen.getByText("Job ready")).toBeInTheDocument();
    expect(screen.getByText("Covered").compareDocumentPosition(screen.getByText("Job ready check")) & Node.DOCUMENT_POSITION_PRECEDING).toBeTruthy();
    unmount();
    const b = renderIt({ verdict: verdict("ready", [6, 6, 6, 6, 6]) });
    expect(screen.getByText("Not job ready yet")).toBeInTheDocument();
    b.unmount();
    renderIt({ verdict: verdict("ready", [9, 9]) });
    expect(screen.getByText(/\(2 of 5 done\)/)).toBeInTheDocument();
  });

  it("shows the verdict even without interview data in the readiness view", () => {
    renderIt({ data: empty, verdict: verdict("ready", []) });
    expect(screen.getByText(/\(0 of 5 done\)/)).toBeInTheDocument();
  });

  it("shows a verdict skeleton while the interview data loads, including idle", () => {
    const { unmount } = renderIt({ verdict: verdict("loading", []) });
    expect(screen.getByTestId("verdict-skeleton")).toBeInTheDocument();
    unmount();
    renderIt({ verdict: verdict("idle", []) });
    expect(screen.getByTestId("verdict-skeleton")).toBeInTheDocument();
  });

  it("shows an inline error with Retry wired to the interview reload", () => {
    const reload = jest.fn();
    const { onRetry } = renderIt({ verdict: verdict("error", [], reload) });
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(reload).toHaveBeenCalledTimes(1);
    expect(onRetry).not.toHaveBeenCalled();
    expect(screen.getByText("Covered")).toBeInTheDocument();
  });
});
