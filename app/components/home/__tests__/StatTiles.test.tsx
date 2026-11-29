import { render, screen } from "@testing-library/react";
import StatTiles from "../StatTiles";
import type { SharedTopic, Subject, Task, Topic } from "@/app/actions";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

const allOn = () => ({
  topics: { enabled: true },
  notes: { tasks: true },
  social: { sharedTopics: true },
  interview: { enabled: true, progressTracking: true },
});

const topics = Array.from({ length: 38 }, (_, i) => ({ _id: `t${i}`, title: `T${i}`, description: "", linkedTopics: [] })) as Topic[];
const subjects = [1, 2, 3, 4].map((i) => ({ _id: `s${i}`, title: `S${i}`, description: "" })) as Subject[];
const tasks = [
  ...Array.from({ length: 7 }, () => ({ title: "o", description: "", completed: false })),
  ...Array.from({ length: 12 }, () => ({ title: "d", description: "", completed: true })),
] as Task[];
const share = (id: string, by: string, ids: string[]): SharedTopic => ({
  _id: id,
  sharedBy: by,
  sharedByName: by,
  sharedWith: [],
  topicIds: ids,
  topics: ids.map((t) => ({ _id: t, title: t, description: "", linkedTopics: [] })),
});
const shared = [share("a", "u1", ["x1", "x2"]), share("b", "u2", ["x2", "x3"])];
const trend = [7, 8, 6, 7, 8, 7.3].map((score) => ({ score }));

const base = () => ({
  topics: { status: "ready" as const, data: topics },
  subjects: { status: "ready" as const, data: subjects },
  tasks: { status: "ready" as const, data: tasks },
  shared: { status: "ready" as const, data: shared },
  interview: { status: "ready" as const, data: trend },
});

beforeEach(() => {
  flags = allOn();
});

describe("StatTiles", () => {
  it("renders four link tiles with values, captions and hrefs", () => {
    render(<StatTiles {...base()} />);
    const t = screen.getByRole("link", { name: "Topics: 38, 4 subjects" });
    expect(t).toHaveAttribute("href", "/topics");
    expect(t).toHaveTextContent("38");
    const o = screen.getByRole("link", { name: "Open tasks: 7, 12 done" });
    expect(o).toHaveAttribute("href", "/crud");
    const s = screen.getByRole("link", { name: "Shared with you: 3, from 2 people" });
    expect(s).toHaveAttribute("href", "/topics?mode=view&shared=1");
    const i = screen.getByRole("link", { name: "Interview average: 7.2 / 10, 6 interviews" });
    expect(i).toHaveAttribute("href", "/mock-interview?tab=progress");
    expect(i).toHaveTextContent("7.2");
    expect(i).toHaveTextContent("/ 10");
  });

  it("uses singular captions", () => {
    render(
      <StatTiles
        {...base()}
        subjects={{ status: "ready", data: subjects.slice(0, 1) }}
        shared={{ status: "ready", data: [share("a", "u1", ["x1"])] }}
        interview={{ status: "ready", data: [{ score: 8 }] }}
      />
    );
    expect(screen.getByText("1 subject")).toBeInTheDocument();
    expect(screen.getByText("from 1 person")).toBeInTheDocument();
    expect(screen.getByText("1 interview")).toBeInTheDocument();
  });

  it("omits the subjects caption when subjects failed", () => {
    render(<StatTiles {...base()} subjects={{ status: "error", data: [] }} />);
    expect(screen.getByRole("link", { name: "Topics: 38" })).toBeInTheDocument();
  });

  it("shows a dash and an error hint for a failed source without hiding other tiles", () => {
    render(<StatTiles {...base()} tasks={{ status: "error", data: [] }} />);
    const failed = screen.getByRole("link", { name: /open tasks: couldn't load/i });
    expect(failed).toHaveTextContent("-");
    expect(failed).toHaveTextContent("Couldn't load");
    expect(failed).not.toHaveTextContent("0");
    expect(screen.getByRole("link", { name: /topics: 38/i })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /shared with you: 3/i })).toBeInTheDocument();
  });

  it("shows skeletons while loading", () => {
    render(<StatTiles {...base()} topics={{ status: "loading", data: [] }} />);
    expect(screen.getByTestId("tile-skeleton")).toHaveAttribute("aria-busy", "true");
  });

  it("shows a dash and 'No interviews yet' with an empty trend", () => {
    render(<StatTiles {...base()} interview={{ status: "ready", data: [] }} />);
    const i = screen.getByRole("link", { name: /interview average/i });
    expect(i).toHaveTextContent("-");
    expect(i).toHaveTextContent("No interviews yet");
  });

  it.each([
    ["topics.enabled", "topics", "enabled", /^topics:/i],
    ["notes.tasks", "notes", "tasks", /^open tasks:/i],
    ["social.sharedTopics", "social", "sharedTopics", /^shared with you:/i],
    ["interview.enabled", "interview", "enabled", /^interview average:/i],
    ["interview.progressTracking", "interview", "progressTracking", /^interview average:/i],
  ])("hides the matching tile when %s is off", (_n, group, key, name) => {
    flags[group][key] = false;
    render(<StatTiles {...base()} />);
    expect(screen.queryByRole("link", { name })).toBeNull();
    expect(screen.getAllByRole("link").length).toBeGreaterThanOrEqual(2);
  });

  it("renders nothing when every tile is gated off", () => {
    flags = { topics: {}, notes: {}, social: {}, interview: {} };
    const { container } = render(<StatTiles {...base()} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("scrolls horizontally on phones", () => {
    render(<StatTiles {...base()} />);
    expect(screen.getByRole("region", { name: "Summary" }).className).toContain("overflow-x-auto");
  });
});
