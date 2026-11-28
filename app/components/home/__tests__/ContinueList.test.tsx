import { fireEvent, render, screen, within } from "@testing-library/react";
import ContinueList from "../ContinueList";
import type { Subject, Topic } from "@/app/actions";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

const NOW = new Date(2025, 10, 28, 15, 0, 0);
const subjects: Subject[] = [{ _id: "s1", title: "Algorithms", description: "", color: "#C084FC" }];
const mk = (id: string, updatedAt: Date, extra: Partial<Topic> = {}): Topic => ({
  _id: id,
  title: `Topic ${id}`,
  description: "",
  linkedTopics: [],
  updatedAt,
  ...extra,
});
const topics: Topic[] = [
  mk("a", new Date(NOW.getTime() - 2 * 60_000), { subjectId: "s1" }),
  mk("b", new Date(NOW.getTime() - 26 * 3_600_000)),
  mk("c", new Date(NOW.getTime() - 3 * 86_400_000)),
  mk("d", new Date(NOW.getTime() - 4 * 86_400_000)),
  mk("e", new Date(NOW.getTime() - 5 * 86_400_000)),
  mk("f", new Date(NOW.getTime() - 6 * 86_400_000)),
];

const ready = (data: Topic[]) => ({ status: "ready" as const, data });
const subs = { status: "ready" as const, data: subjects };

beforeEach(() => {
  flags = { topics: { enabled: true, viewPage: true } };
  jest.useFakeTimers().setSystemTime(NOW);
});
afterEach(() => jest.useRealTimers());

describe("ContinueList", () => {
  it("lists the 5 most recent topics as links with subject, dot and relative time", () => {
    render(<ContinueList topics={ready(topics)} subjects={subs} onRetry={jest.fn()} />);
    const region = screen.getByRole("region", { name: "Continue where you left off" });
    const rows = within(region).getAllByRole("listitem");
    expect(rows).toHaveLength(5);
    const first = within(rows[0]).getByRole("link");
    expect(first).toHaveAttribute("href", "/topics?mode=view&topicId=a");
    expect(first).toHaveTextContent("Topic a");
    expect(first).toHaveTextContent("Algorithms");
    expect(first).toHaveTextContent("2 min ago");
    const dot = first.querySelector("[aria-hidden='true']") as HTMLElement;
    expect(dot).toHaveStyle({ backgroundColor: "#C084FC" });
    expect(rows[1]).toHaveTextContent("No subject");
    expect(rows[1]).toHaveTextContent("Yesterday");
    expect(screen.queryByText("Topic f")).toBeNull();
  });

  it("links to /topics?topicId= when the view page is off", () => {
    flags.topics.viewPage = false;
    render(<ContinueList topics={ready(topics)} subjects={subs} onRetry={jest.fn()} />);
    expect(screen.getByRole("link", { name: /topic a/i })).toHaveAttribute("href", "/topics?topicId=a");
  });

  it("has an All topics link", () => {
    render(<ContinueList topics={ready(topics)} subjects={subs} onRetry={jest.fn()} />);
    expect(screen.getByRole("link", { name: "All topics" })).toHaveAttribute("href", "/topics");
  });

  it("shows a skeleton while loading", () => {
    render(<ContinueList topics={{ status: "loading", data: [] }} subjects={subs} onRetry={jest.fn()} />);
    expect(screen.getByTestId("continue-skeleton")).toHaveAttribute("aria-busy", "true");
  });

  it("shows an error with Retry", () => {
    const onRetry = jest.fn();
    render(<ContinueList topics={{ status: "error", data: [] }} subjects={subs} onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn't load/i);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it("shows an empty state with a create link", () => {
    render(<ContinueList topics={ready([])} subjects={subs} onRetry={jest.fn()} />);
    expect(screen.getByRole("link", { name: "Create your first topic" })).toHaveAttribute("href", "/topics?action=new");
  });

  it("still lists topics (as No subject) when subjects failed", () => {
    render(<ContinueList topics={ready(topics)} subjects={{ status: "error", data: [] }} onRetry={jest.fn()} />);
    expect(screen.getAllByText("No subject").length).toBe(5);
  });

  it("renders nothing when topics are disabled", () => {
    flags.topics.enabled = false;
    const { container } = render(<ContinueList topics={ready(topics)} subjects={subs} onRetry={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
