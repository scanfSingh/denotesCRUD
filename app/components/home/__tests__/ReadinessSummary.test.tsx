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

  it("shows a skeleton while loading (idle counts as loading)", () => {
    const { unmount } = renderIt({ status: "loading" });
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
