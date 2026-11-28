import { useState } from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import TopicsReadView from "@/app/topics/TopicsReadView";
import * as actions from "@/app/actions";

jest.mock("@/app/actions", () => ({
  getTopics: jest.fn(),
  getSubjects: jest.fn(),
  getTopic: jest.fn(),
  createTopic: jest.fn(),
  updateTopic: jest.fn(),
  deleteTopic: jest.fn(),
  linkTopics: jest.fn(),
  unlinkTopics: jest.fn(),
  createSubject: jest.fn(),
  updateSubject: jest.fn(),
  deleteSubject: jest.fn(),
}));

const a = actions as unknown as Record<string, jest.Mock>;

const topics = [
  { _id: "t1", title: "Root A", description: "<p>Alpha <b>bold</b> &amp; more</p>", linkedTopics: ["t2"], subjectId: "s1", createdAt: new Date("2024-01-02"), updatedAt: new Date("2024-03-01") },
  { _id: "t2", title: "Child B", description: "<p>Beta</p>", linkedTopics: ["t1"], parentTopicId: "t1", updatedAt: new Date("2024-05-01") },
  { _id: "t3", title: "Loose C", description: "", linkedTopics: [] },
];
const subjects = [{ _id: "s1", title: "Math", description: "", color: "#6366f1" }];

const onSelected = jest.fn();
const onRequestEdit = jest.fn();

function Harness({ selectedTopicId = null }: { selectedTopicId?: string | null }) {
  const [q, setQ] = useState("");
  const [f, setF] = useState<string | null>(null);
  return (
    <TopicsReadView
      searchQuery={q}
      onSearchQueryChange={setQ}
      activeSubjectFilter={f}
      onActiveSubjectFilterChange={setF}
      selectedTopicId={selectedTopicId}
      onSelectedTopicIdChange={onSelected}
      onRequestEdit={onRequestEdit}
    />
  );
}

const headings = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent);
const rail = () => within(screen.getByRole("navigation", { name: "Subjects" }));
const card = (name: string) => screen.getByRole("heading", { name, level: 3 }).closest("button") as HTMLElement;

beforeEach(() => {
  jest.resetAllMocks();
  a.getTopics.mockResolvedValue(topics);
  a.getSubjects.mockResolvedValue(subjects);
  a.getTopic.mockResolvedValue(null);
  Element.prototype.scrollIntoView = jest.fn();
});

async function renderLoaded(selectedTopicId: string | null = null) {
  render(<Harness selectedTopicId={selectedTopicId} />);
  await screen.findByRole("heading", { name: "Root A", level: 3 });
}

describe("TopicsReadView", () => {
  it("shows no create/edit/delete/link/share controls and calls no mutations", async () => {
    await renderLoaded();
    const names = screen.getAllByRole("button").map((b) => (b.textContent || "") + (b.getAttribute("title") || "") + (b.getAttribute("aria-label") || ""));
    names.forEach((n) => expect(n).not.toMatch(/new topic|add topic|add subject|delete|unlink|link to|share|^edit$/i));
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("New topic")).toBeNull();
    ["createTopic", "updateTopic", "deleteTopic", "linkTopics", "unlinkTopics", "createSubject", "updateSubject", "deleteSubject"].forEach(
      (n) => expect(a[n]).not.toHaveBeenCalled()
    );
  });

  it("shows the header with the four stat chips and no max-w-7xl wrapper", async () => {
    const { container } = render(<Harness />);
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    expect(screen.getByRole("heading", { name: "Topics", level: 1 })).toBeInTheDocument();
    const chips = within(screen.getByRole("list", { name: "Topic statistics" }));
    expect(chips.getByText("1 subject")).toBeInTheDocument();
    expect(chips.getByText("3 topics")).toBeInTheDocument();
    expect(chips.getByText("2 root")).toBeInTheDocument();
    expect(chips.getByText("2 linked")).toBeInTheDocument();
    expect(container.querySelector(".max-w-7xl")).toBeNull();
    expect(container.querySelector(".xl\\:grid-cols-\\[220px_minmax\\(0\\,1fr\\)_400px\\]")).not.toBeNull();
  });

  it("filters by search, shows the results count, clears, and shows the empty state", async () => {
    await renderLoaded();
    const input = screen.getByLabelText("Search topics");
    fireEvent.change(input, { target: { value: "Loose" } });
    expect(headings()).toEqual(["Loose C"]);
    expect(screen.getByText("Showing 1 of 3 topics")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(headings()).toHaveLength(3);
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "alpha" } }); // description match, case-insensitive
    expect(headings()).toEqual(["Root A"]);
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(screen.getByText("No topics match your search.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Clear search"));
    expect(headings()).toHaveLength(3);
  });

  it("focuses the search on Cmd+K / Ctrl+K only", async () => {
    await renderLoaded();
    const input = screen.getByLabelText("Search topics");
    fireEvent.keyDown(document.body, { key: "k" });
    expect(input).not.toHaveFocus();
    fireEvent.keyDown(document.body, { key: "k", metaKey: true });
    expect(input).toHaveFocus();
    input.blur();
    fireEvent.keyDown(document.body, { key: "k", ctrlKey: true });
    expect(input).toHaveFocus();
  });

  it("filters by subject rail using the inherited subject, and by Unassigned", async () => {
    await renderLoaded();
    const mathTab = rail().getByRole("button", { name: /Math/ });
    expect(mathTab).toHaveTextContent("2"); // t1 direct + t2 inherited
    fireEvent.click(mathTab);
    expect(mathTab).toHaveAttribute("aria-pressed", "true");
    expect(headings().sort()).toEqual(["Child B", "Root A"]);
    const unassigned = rail().getByRole("button", { name: /Unassigned/ });
    expect(unassigned).toHaveTextContent("1");
    fireEvent.click(unassigned);
    expect(headings()).toEqual(["Loose C"]);
    fireEvent.click(rail().getByRole("button", { name: /^All/ }));
    expect(headings()).toHaveLength(3);
  });

  it("sorts the cards: Title A-Z by default, then recently updated with missing timestamps last", async () => {
    await renderLoaded();
    expect(headings()).toEqual(["Child B", "Loose C", "Root A"]);
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "updated" } });
    expect(headings()).toEqual(["Child B", "Root A", "Loose C"]);
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "created" } });
    expect(headings()).toEqual(["Root A", "Child B", "Loose C"]);
  });

  it("toggles Grid and Tree layouts with aria-pressed; tree has Expand all / Collapse all", async () => {
    await renderLoaded();
    expect(screen.getByRole("button", { name: "Grid" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("tree")).toBeNull();
    expect(screen.queryByRole("button", { name: /Expand all/i })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Tree" }));
    expect(screen.getByRole("button", { name: "Tree" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull(); // cards gone
    expect(screen.getAllByRole("treeitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /Collapse all/i }));
    expect(screen.getAllByRole("treeitem")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /Expand all/i }));
    expect(screen.getAllByRole("treeitem")).toHaveLength(3);
  });

  it("cards are single buttons with breadcrumb, plain-text excerpt, subject badge and counts", async () => {
    await renderLoaded();
    const child = card("Child B");
    expect(within(child).getByText("Root A")).toBeInTheDocument(); // breadcrumb
    expect(within(child).getByText("Math")).toBeInTheDocument(); // inherited badge
    expect(within(child).getByText("1 link · 0 sub-topics")).toBeInTheDocument();
    const root = card("Root A");
    expect(within(root).getByText("Alpha bold & more")).toBeInTheDocument(); // no markup
    expect(root.querySelector("b")).toBeNull();
    expect(within(root).getByText("1 link · 1 sub-topic")).toBeInTheDocument();
    expect(root).toHaveAttribute("aria-pressed", "false");
  });

  it("opens the reading pane for a card with full HTML, linked chips and Edit; Close and Escape dismiss it", async () => {
    await renderLoaded();
    expect(screen.queryByRole("region", { name: "Selected topic" })).toBeNull();
    expect(screen.queryByText("Linked Topics")).toBeNull();
    fireEvent.click(card("Root A"));
    const pane = within(screen.getByRole("region", { name: "Selected topic" }));
    expect(card("Root A")).toHaveAttribute("aria-pressed", "true");
    expect(pane.getByRole("heading", { name: "Root A", level: 2 })).toBeInTheDocument();
    expect(pane.getByText("bold").tagName).toBe("B"); // full HTML
    expect(pane.getByText("Linked Topics")).toBeInTheDocument();
    fireEvent.click(pane.getByRole("button", { name: "Edit" }));
    expect(onRequestEdit).toHaveBeenCalledWith("t1");

    fireEvent.click(pane.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("region", { name: "Selected topic" })).toBeNull();

    fireEvent.click(card("Loose C"));
    expect(screen.getByRole("region", { name: "Selected topic" })).toBeInTheDocument();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "Selected topic" })).toBeNull();
  });

  it("a linked chip selects the target topic and scrolls to and highlights it", async () => {
    await renderLoaded();
    fireEvent.click(card("Root A"));
    const pane = within(screen.getByRole("region", { name: "Selected topic" }));
    fireEvent.click(pane.getByRole("button", { name: "Child B" }));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(pane.getByRole("heading", { name: "Child B", level: 2 })).toBeInTheDocument();
    expect(card("Child B")).toHaveClass("ring-2");
  });

  it("the parent breadcrumb in the pane navigates to the parent", async () => {
    await renderLoaded();
    fireEvent.click(card("Child B"));
    const pane = within(screen.getByRole("region", { name: "Selected topic" }));
    fireEvent.click(within(screen.getByRole("navigation", { name: "Parent topics" })).getByRole("button", { name: "Root A" }));
    expect(pane.getByRole("heading", { name: "Root A", level: 2 })).toBeInTheDocument();
  });

  it("shows the empty state when there are no topics", async () => {
    a.getTopics.mockResolvedValue([]);
    render(<Harness />);
    expect(await screen.findByText("No topics yet")).toBeInTheDocument();
  });

  it("applies a topicId deep link: selects the topic in the pane and scrolls to it", async () => {
    await renderLoaded("t2");
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    expect(screen.getByRole("heading", { name: "Child B", level: 2 })).toBeInTheDocument();
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith("t2"));
  });

  it("ignores an unknown topicId without error", async () => {
    await renderLoaded("nope");
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith(null));
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
    expect(screen.queryByRole("region", { name: "Selected topic" })).toBeNull();
    expect(screen.queryByText(/failed/i)).toBeNull();
  });

  it("shows a loading state while topics are fetched", async () => {
    let resolve!: (v: unknown) => void;
    a.getTopics.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<Harness />);
    expect(await screen.findByText("Loading your knowledge base...")).toBeInTheDocument();
    resolve(topics);
    await screen.findByRole("heading", { name: "Root A", level: 3 });
  });

  it("keeps rendering when loading fails", async () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    a.getTopics.mockRejectedValue(new Error("down"));
    render(<Harness />);
    expect(await screen.findByText("No topics yet")).toBeInTheDocument();
    spy.mockRestore();
  });
});
