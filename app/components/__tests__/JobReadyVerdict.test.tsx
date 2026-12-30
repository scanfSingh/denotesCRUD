import { fireEvent, render, screen, within } from "@testing-library/react";
import JobReadyVerdict from "../JobReadyVerdict";
import type { TrendPoint } from "@/lib/interview/progress";

function trend(scores: number[]): TrendPoint[] {
  return scores.map((score, i) => ({
    sessionId: `s${i}`,
    role: `Role${i}`,
    difficulty: "mid",
    score,
    completedAt: new Date(Date.UTC(2025, 0, 1 + i)).toISOString(),
  }));
}

describe("JobReadyVerdict", () => {
  it("ready: badge text with an aria-hidden check icon, no gap text", () => {
    const { container } = render(<JobReadyVerdict status="ready" trend={trend([8, 8, 9, 8, 9])} />);
    expect(screen.getByText("Job ready")).toBeInTheDocument();
    expect(screen.queryByText("Not job ready yet")).toBeNull();
    expect(screen.getByText("Average 8.4 across your last 5 interviews.")).toBeInTheDocument();
    expect(screen.queryByText(/need 8\.0/)).toBeNull();
    expect(container.querySelector('[data-testid="job-ready-verdict"] span svg[aria-hidden="true"]')).not.toBeNull();
  });

  it("exactly 8.0 is ready", () => {
    render(<JobReadyVerdict status="ready" trend={trend([8, 8, 8, 8, 8])} />);
    expect(screen.getByText("Job ready")).toBeInTheDocument();
  });

  it("not ready: badge, gap text, and never an average of 8.0", () => {
    render(<JobReadyVerdict status="ready" trend={trend([7, 7, 7, 7, 8])} />);
    expect(screen.getByText("Not job ready yet")).toBeInTheDocument();
    expect(screen.getByText("Average 7.2, need 8.0 (0.8 to go).")).toBeInTheDocument();
    expect(screen.queryByText("Job ready")).toBeNull();
  });

  it("insufficient: no ready/not-ready badge, progress text, placeholders", () => {
    render(<JobReadyVerdict status="ready" trend={trend([7, 9, 8, 8])} />);
    expect(screen.getByText("No verdict yet")).toBeInTheDocument();
    expect(screen.queryByText("Job ready")).toBeNull();
    expect(screen.queryByText("Not job ready yet")).toBeNull();
    expect(screen.getByText("Complete 5 interviews that count to get your verdict (4 of 5 done).")).toBeInTheDocument();
    expect(screen.getAllByTestId("verdict-bar")).toHaveLength(4);
    expect(screen.getAllByTestId("verdict-placeholder")).toHaveLength(1);
    expect(screen.queryByTestId("verdict-average-line")).toBeNull();
  });

  it("empty: 0 of 5 with five placeholders", () => {
    render(<JobReadyVerdict status="ready" trend={[]} />);
    expect(screen.getByText(/\(0 of 5 done\)/)).toBeInTheDocument();
    expect(screen.getAllByTestId("verdict-placeholder")).toHaveLength(5);
    expect(screen.queryAllByTestId("verdict-bar")).toHaveLength(0);
  });

  it("the three states use three different text labels", () => {
    const labels = [trend([9, 9, 9, 9, 9]), trend([1, 1, 1, 1, 1]), trend([])].map((t) => {
      const { container, unmount } = render(<JobReadyVerdict status="ready" trend={t} />);
      const text = container.querySelector("span.rounded-full")?.textContent;
      unmount();
      return text;
    });
    expect(new Set(labels).size).toBe(3);
  });

  it("graph: one bar per score, threshold label, average line only with 5", () => {
    const { rerender } = render(<JobReadyVerdict status="ready" trend={trend([6, 7, 8, 9, 10])} />);
    expect(screen.getAllByTestId("verdict-bar")).toHaveLength(5);
    expect(screen.getByText("8 to be job ready")).toBeInTheDocument();
    expect(screen.getByTestId("verdict-average-line")).toBeInTheDocument();
    expect(screen.getByText("Avg 8.0")).toBeInTheDocument();
    rerender(<JobReadyVerdict status="ready" trend={trend([6, 7])} />);
    expect(screen.getAllByTestId("verdict-bar")).toHaveLength(2);
    expect(screen.getByText("8 to be job ready")).toBeInTheDocument();
    expect(screen.queryByTestId("verdict-average-line")).toBeNull();
  });

  it("uses only the newest 5 in the graph and table", () => {
    render(<JobReadyVerdict status="ready" trend={trend([1, 2, 9, 9, 9, 9, 9])} />);
    expect(screen.getAllByTestId("verdict-bar")).toHaveLength(5);
    expect(screen.getAllByRole("row")).toHaveLength(6); // header + 5
  });

  it("svg is role=img with a full aria-label, and a hidden table lists the scores", () => {
    render(<JobReadyVerdict status="ready" trend={trend([7, 8, 9, 8, 7])} />);
    const img = screen.getByRole("img");
    expect(img).toHaveAttribute(
      "aria-label",
      "Last 5 interview scores, oldest to newest: 7, 8, 9, 8, 7. Average 7.8. Needed 8 to be job ready. Verdict: not job ready yet."
    );
    const table = screen.getByRole("table", { name: "Last 5 interview scores" });
    expect(table).toHaveClass("sr-only");
    const rows = within(table).getAllByRole("row").slice(1);
    expect(rows.map((r) => within(r).getAllByRole("cell")[2].textContent)).toEqual(["7/10", "8/10", "9/10", "8/10", "7/10"]);
    expect(within(rows[0]).getByText("Role0")).toBeInTheDocument();
  });

  it.each([[[7, 9]], [[]]])("insufficient aria-label for %j has the words on screen", (scores) => {
    render(<JobReadyVerdict status="ready" trend={trend(scores)} />);
    const shown = `Complete 5 interviews that count to get your verdict (${scores.length} of 5 done).`;
    expect(screen.getByText(shown)).toBeInTheDocument();
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain(shown);
  });

  it("insufficient aria-label mentions progress", () => {
    render(<JobReadyVerdict status="ready" trend={trend([7, 9])} />);
    expect(screen.getByRole("img").getAttribute("aria-label")).toContain("2 of 5");
  });

  it("loading shows an aria-busy skeleton and no verdict", () => {
    const { container } = render(<JobReadyVerdict status="loading" trend={[]} />);
    expect(screen.getByTestId("verdict-skeleton")).toBeInTheDocument();
    expect(container.querySelector('[aria-busy="true"]')).not.toBeNull();
    expect(screen.getByText("Loading your job ready check")).toBeInTheDocument();
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("No verdict yet")).toBeNull();
  });

  it("error shows an alert and Retry calls onRetry", () => {
    const onRetry = jest.fn();
    render(<JobReadyVerdict status="error" trend={[]} onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn't load your job ready check.");
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("heading level follows the prop and the caption is explicit", () => {
    const { rerender } = render(<JobReadyVerdict status="ready" trend={[]} headingLevel="h2" />);
    expect(screen.getByRole("heading", { level: 2, name: "Job ready check" })).toBeInTheDocument();
    rerender(<JobReadyVerdict status="ready" trend={[]} />);
    expect(screen.getByRole("heading", { level: 3, name: "Job ready check" })).toBeInTheDocument();
    expect(screen.getByText("Average of your last 5 interviews")).toBeInTheDocument();
  });

  it("never uses text-slate-500", () => {
    for (const t of [trend([9, 9, 9, 9, 9]), trend([1]), trend([])]) {
      const { container, unmount } = render(<JobReadyVerdict status="ready" trend={t} />);
      expect(container.innerHTML).not.toContain("text-slate-500");
      unmount();
    }
  });
});
