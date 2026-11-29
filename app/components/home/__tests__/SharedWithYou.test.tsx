import { fireEvent, render, screen, within } from "@testing-library/react";
import SharedWithYou from "../SharedWithYou";
import type { SharedTopic } from "@/app/actions";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

const NOW = new Date(2025, 10, 28, 15, 0, 0);
const share = (id: string, name: string, title: string, desc: string, ageH: number): SharedTopic => ({
  _id: id,
  sharedBy: `u-${name}`,
  sharedByName: name,
  sharedWith: [],
  topicIds: [id],
  topics: [{ _id: `t-${id}`, title, description: desc, linkedTopics: [] }],
  createdAt: new Date(NOW.getTime() - ageH * 3_600_000),
});
const data = [
  share("1", "Priya Rao", "Kafka basics", "<p>Topics, <b>partitions</b> &amp; groups</p>", 3),
  share("2", "Arjun Menon", "Graph BFS", "", 30),
  share("3", "Priya Rao", "Checklist", "<p>Requirements</p>", 100),
  share("4", "Zed", "Fourth", "<p>x</p>", 200),
];

beforeEach(() => {
  flags = { social: { sharedTopics: true } };
  jest.useFakeTimers().setSystemTime(NOW);
});
afterEach(() => jest.useRealTimers());

describe("SharedWithYou", () => {
  it("shows at most 3 cards (newest first) as links with avatar, name, time and plain-text excerpt", () => {
    const { container } = render(<SharedWithYou shared={{ status: "ready", data }} onRetry={jest.fn()} />);
    const region = screen.getByRole("region", { name: "Shared with you" });
    const cards = within(region).getAllByRole("listitem");
    expect(cards).toHaveLength(3);
    const first = within(cards[0]).getByRole("link", { name: /kafka basics/i });
    expect(first).toHaveAttribute("href", "/topics?mode=view&shared=1&topicId=t-1");
    expect(first).toHaveTextContent("PR");
    expect(first).toHaveTextContent("Priya Rao");
    expect(first).toHaveTextContent("3 h ago");
    expect(first).toHaveTextContent("Topics, partitions & groups");
    expect(first.textContent).not.toContain("<");
    expect(screen.queryByText("Fourth")).toBeNull();
    expect(container.querySelector('[class*="gradient"]')).toBeNull();
  });

  it("shows a placeholder when a topic has no description", () => {
    render(<SharedWithYou shared={{ status: "ready", data }} onRetry={jest.fn()} />);
    expect(screen.getByText("No description")).toBeInTheDocument();
  });

  it("links View all to the Shared source in Topics", () => {
    render(<SharedWithYou shared={{ status: "ready", data }} onRetry={jest.fn()} />);
    expect(screen.getByRole("link", { name: /^view all$/i })).toHaveAttribute("href", "/topics?mode=view&shared=1");
  });

  it("shows the empty state with Find friends and no View all", () => {
    render(<SharedWithYou shared={{ status: "ready", data: [] }} onRetry={jest.fn()} />);
    expect(screen.getByText(/no shared topics yet/i)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /find friends/i })).toHaveAttribute("href", "/friends");
    expect(screen.queryByRole("link", { name: /view all/i })).toBeNull();
  });

  it("shows skeletons while loading", () => {
    render(<SharedWithYou shared={{ status: "loading", data: [] }} onRetry={jest.fn()} />);
    expect(screen.getAllByTestId("shared-skeleton")).toHaveLength(3);
  });

  it("shows an error with Retry", () => {
    const onRetry = jest.fn();
    render(<SharedWithYou shared={{ status: "error", data: [] }} onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn't load/i);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("renders nothing when shared topics are disabled", () => {
    flags.social.sharedTopics = false;
    const { container } = render(<SharedWithYou shared={{ status: "ready", data }} onRetry={jest.fn()} />);
    expect(container).toBeEmptyDOMElement();
  });
});
