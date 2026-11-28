import { render, screen } from "@testing-library/react";
import GreetingRow from "../GreetingRow";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));

const allOn = () => ({
  topics: { enabled: true },
  notes: { tasks: true },
  audioNotes: { enabled: true },
  interview: { enabled: true },
});

beforeEach(() => {
  flags = allOn();
  jest.useFakeTimers().setSystemTime(new Date(2025, 10, 28, 15, 0, 0));
});
afterEach(() => jest.useRealTimers());

describe("GreetingRow", () => {
  it("shows the greeting with the first name as the page h1, plus the date", () => {
    render(<GreetingRow name="Sam Kumar" />);
    expect(screen.getByRole("heading", { level: 1, name: "Good afternoon, Sam" })).toBeInTheDocument();
    expect(screen.getByText(/friday/i)).toBeInTheDocument();
    expect(screen.getByText(/november/i)).toBeInTheDocument();
  });

  it("omits the comma when there is no name", () => {
    render(<GreetingRow name={null} />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Good afternoon$/);
  });

  it("changes the greeting with the time of day", () => {
    jest.setSystemTime(new Date(2025, 10, 28, 8, 0, 0));
    render(<GreetingRow name="Sam" />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Good morning, Sam");
  });

  it("renders the quick-create links with the right hrefs", () => {
    render(<GreetingRow name="Sam" />);
    const nav = screen.getByRole("navigation", { name: "Quick create" });
    expect(nav).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "New topic" })).toHaveAttribute("href", "/topics?action=new");
    expect(screen.getByRole("link", { name: "New task" })).toHaveAttribute("href", "/crud");
    expect(screen.getByRole("link", { name: "Record note" })).toHaveAttribute("href", "/audio-notes");
    expect(screen.getByRole("link", { name: "Practice interview" })).toHaveAttribute("href", "/mock-interview");
  });

  it("styles New topic as primary and keeps 44px targets", () => {
    render(<GreetingRow name="Sam" />);
    expect(screen.getByRole("link", { name: "New topic" }).className).toContain("bg-indigo-600");
    expect(screen.getByRole("link", { name: "New task" }).className).not.toContain("bg-indigo-600");
    expect(screen.getByRole("link", { name: "New task" }).className).toContain("min-h-11");
    expect(screen.getByRole("link", { name: "New topic" }).className).not.toMatch(/gradient|from-|to-/);
  });

  it.each([
    ["topics.enabled", "topics", "enabled", "New topic"],
    ["notes.tasks", "notes", "tasks", "New task"],
    ["audioNotes.enabled", "audioNotes", "enabled", "Record note"],
    ["interview.enabled", "interview", "enabled", "Practice interview"],
  ])("hides the link when %s is off", (_n, group, key, label) => {
    flags[group][key] = false;
    render(<GreetingRow name="Sam" />);
    expect(screen.queryByRole("link", { name: label })).toBeNull();
    expect(screen.getAllByRole("link")).toHaveLength(3);
  });
});
