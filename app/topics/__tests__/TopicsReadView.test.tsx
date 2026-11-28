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

const mockMatchMedia = (matches: boolean) =>
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({ matches, media: query, addEventListener: jest.fn(), removeEventListener: jest.fn() }),
  });

const rows = () => Array.from(document.querySelectorAll<HTMLElement>("button[data-topic-id]"));
const titles = () => rows().map((el) => el.querySelector("span.block")?.textContent);
const item = (id: string) => document.querySelector<HTMLElement>(`button[data-topic-id="${id}"]`)!;
const navigator_ = () => within(screen.getByRole("complementary", { name: "Topic list" }));
const reader = () => within(screen.getByRole("region", { name: "Selected topic" }));

beforeEach(() => {
  jest.resetAllMocks();
  a.getTopics.mockResolvedValue(topics);
  a.getSubjects.mockResolvedValue(subjects);
  a.getTopic.mockResolvedValue(null);
  Element.prototype.scrollIntoView = jest.fn();
  // @ts-expect-error jsdom has no matchMedia: the hook defaults to desktop
  delete window.matchMedia;
  document.body.style.overflow = "";
});

afterEach(() => {
  jest.useRealTimers();
});

async function renderLoaded(selectedTopicId: string | null = null) {
  render(<Harness selectedTopicId={selectedTopicId} />);
  await waitFor(() => expect(rows()).toHaveLength(3));
}

describe("TopicsReadView", () => {
  it("shows no create/edit/delete/link/share controls and calls no mutations", async () => {
    await renderLoaded();
    const names = screen.getAllByRole("button").map((b) => (b.textContent || "") + (b.getAttribute("title") || "") + (b.getAttribute("aria-label") || ""));
    names.forEach((n) => expect(n).not.toMatch(/new topic|add topic|add subject|delete|unlink|link to|share|^edit$/i));
    expect(screen.queryByRole("button", { name: "Subject options" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Collapse navigator" })).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("New topic")).toBeNull();
    ["createTopic", "updateTopic", "deleteTopic", "linkTopics", "unlinkTopics", "createSubject", "updateSubject", "deleteSubject"].forEach(
      (n) => expect(a[n]).not.toHaveBeenCalled()
    );
  });

  it("shows the header without chips, one stat line in the list column and a 300px list grid", async () => {
    const { container } = render(<Harness />);
    await waitFor(() => expect(rows()).toHaveLength(3));
    expect(screen.getByRole("heading", { name: "Topics", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Topic statistics" })).toBeNull();
    expect(screen.getAllByText("1 subject · 3 topics · 2 root · 2 linked")).toHaveLength(1);
    expect(navigator_().getByText("1 subject · 3 topics · 2 root · 2 linked")).toBeInTheDocument();
    expect(container.querySelector(".max-w-7xl")).toBeNull();
    expect(container.innerHTML).toContain("lg:grid-cols-[300px_minmax(0,1fr)]");
  });

  it("filters by search, shows the results count, clears, and shows the empty state", async () => {
    await renderLoaded();
    const input = screen.getByLabelText("Search topics");
    fireEvent.change(input, { target: { value: "Loose" } });
    expect(titles()).toEqual(["Loose C"]);
    expect(screen.getByText("Showing 1 of 3 topics")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(titles()).toHaveLength(3);
    expect(input).toHaveValue("");
    fireEvent.change(input, { target: { value: "alpha" } }); // description match, case-insensitive
    expect(titles()).toEqual(["Root A"]);
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(screen.getByText("No topics match your search.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Clear search", { selector: "button.mt-3" }));
    expect(titles()).toHaveLength(3);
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

  it("filters by the Subject select using inherited counts, and by Unassigned", async () => {
    await renderLoaded();
    const select = screen.getByLabelText("Subject");
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "All topics (3)",
      "Math (2)", // t1 direct + t2 inherited
      "Unassigned (1)",
    ]);
    fireEvent.change(select, { target: { value: "s1" } });
    expect(select).toHaveValue("s1");
    expect(titles().sort()).toEqual(["Child B", "Root A"]);
    fireEvent.change(select, { target: { value: "unassigned" } });
    expect(titles()).toEqual(["Loose C"]);
    fireEvent.change(select, { target: { value: "" } });
    expect(titles()).toHaveLength(3);
  });

  it("sorts the list: Title A-Z by default, then recently updated and created with missing timestamps last", async () => {
    await renderLoaded();
    expect(titles()).toEqual(["Child B", "Loose C", "Root A"]);
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "updated" } });
    expect(titles()).toEqual(["Child B", "Root A", "Loose C"]);
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "created" } });
    expect(titles()).toEqual(["Root A", "Child B", "Loose C"]);
  });

  it("toggles List view and Tree view with aria-pressed; tree has Expand all / Collapse all and disables sort", async () => {
    await renderLoaded();
    const layout = within(screen.getByRole("group", { name: "Layout" }));
    expect(layout.getByRole("button", { name: "List view" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByRole("tree")).toBeNull();
    expect(screen.queryByRole("button", { name: /Expand all/i })).toBeNull();

    fireEvent.click(layout.getByRole("button", { name: "Tree view" }));
    expect(layout.getByRole("button", { name: "Tree view" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByLabelText("Sort by")).toBeDisabled();
    expect(screen.getAllByRole("treeitem")).toHaveLength(3);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: /Collapse all/i }));
    expect(screen.getAllByRole("treeitem")).toHaveLength(2);
    fireEvent.click(screen.getByRole("button", { name: /Expand all/i }));
    expect(screen.getAllByRole("treeitem")).toHaveLength(3);
  });

  it("list items are single buttons with title and meta, no cards or excerpts", async () => {
    await renderLoaded();
    expect(screen.queryByRole("heading", { level: 3 })).toBeNull();
    expect(item("t1")).toHaveTextContent("Math · 1 link · 1 sub-topic");
    expect(item("t2")).toHaveTextContent("Root A · 1 link");
    expect(item("t3")).not.toHaveTextContent("·");
    expect(screen.queryByText(/Alpha/)).toBeNull();
    expect(item("t1")).not.toHaveAttribute("aria-current");
  });

  it("shows a placeholder, then the desktop reader with full HTML, linked chips and Edit; no Close or dialog", async () => {
    await renderLoaded();
    expect(screen.queryByRole("region", { name: "Selected topic" })).toBeNull();
    expect(screen.getByText("Select a topic to read it here.")).toBeInTheDocument();
    fireEvent.click(item("t1"));
    expect(item("t1")).toHaveAttribute("aria-current", "true");
    expect(reader().getByRole("heading", { name: "Root A", level: 2 })).toBeInTheDocument();
    expect(reader().getByText("bold").tagName).toBe("B");
    expect(reader().getByRole("heading", { name: "Linked topics" })).toBeInTheDocument();
    expect(reader().getByText(/^Updated /)).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByRole("button", { name: "Close" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Back to topics" })).toBeNull();
    // selecting from the list does not steal focus; selecting again keeps the topic open
    fireEvent.click(item("t1"));
    expect(reader().getByRole("heading", { name: "Root A", level: 2 })).toBeInTheDocument();
    fireEvent.click(reader().getByRole("button", { name: "Edit" }));
    expect(onRequestEdit).toHaveBeenCalledWith("t1");
  });

  it("announces the shown topic in a live region", async () => {
    await renderLoaded();
    fireEvent.click(item("t2"));
    expect(screen.getAllByRole("status").some((el) => el.textContent === "Showing Child B")).toBe(true);
  });

  it("a linked chip selects the target topic and scrolls to and highlights it", async () => {
    await renderLoaded();
    fireEvent.click(item("t1"));
    fireEvent.click(reader().getByRole("button", { name: "Child B" }));
    expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
    expect(reader().getByRole("heading", { name: "Child B", level: 2 })).toBeInTheDocument();
    expect(item("t2")).toHaveClass("ring-2");
  });

  it("the parent breadcrumb in the reader navigates to the parent", async () => {
    await renderLoaded();
    fireEvent.click(item("t2"));
    fireEvent.click(within(screen.getByRole("navigation", { name: "Parent topics" })).getByRole("button", { name: "Root A" }));
    expect(reader().getByRole("heading", { name: "Root A", level: 2 })).toBeInTheDocument();
  });

  it("the subject breadcrumb sets the subject filter", async () => {
    await renderLoaded();
    fireEvent.click(item("t1"));
    fireEvent.click(reader().getByRole("button", { name: "Math" }));
    expect(screen.getByLabelText("Subject")).toHaveValue("s1");
    expect(titles().sort()).toEqual(["Child B", "Root A"]);
  });

  describe("Previous / Next", () => {
    it("follows the filtered and sorted list, disables at the ends, and keeps focus on the pressed button", async () => {
      await renderLoaded();
      fireEvent.change(screen.getByLabelText("Search topics"), { target: { value: "a" } }); // Root A, Child B
      fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "updated" } }); // Child B, Root A
      expect(titles()).toEqual(["Child B", "Root A"]);
      fireEvent.click(item("t2"));
      expect(screen.getByRole("button", { name: "Previous topic" })).toBeDisabled();
      const next = screen.getByRole("button", { name: "Next topic" });
      next.focus();
      fireEvent.click(next);
      expect(reader().getByRole("heading", { name: "Root A", level: 2 })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Next topic" })).toHaveFocus();
      expect(screen.getByRole("button", { name: "Next topic" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Previous topic" })).toBeEnabled();
      fireEvent.click(screen.getByRole("button", { name: "Previous topic" }));
      expect(reader().getByRole("heading", { name: "Child B", level: 2 })).toBeInTheDocument();
    });

    it("uses depth-first order in Tree view", async () => {
      await renderLoaded();
      fireEvent.click(screen.getByRole("button", { name: "Tree view" }));
      fireEvent.click(document.querySelector('[data-topic-id="t3"]')!); // Loose C, then Root A, then its child B
      fireEvent.click(screen.getByRole("button", { name: "Next topic" }));
      expect(reader().getByRole("heading", { name: "Root A", level: 2 })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Next topic" }));
      expect(reader().getByRole("heading", { name: "Child B", level: 2 })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Next topic" })).toBeDisabled();
    });

    it("disables both when the selected topic is filtered out", async () => {
      await renderLoaded();
      fireEvent.click(item("t3"));
      fireEvent.change(screen.getByLabelText("Search topics"), { target: { value: "alpha" } });
      expect(reader().getByRole("heading", { name: "Loose C", level: 2 })).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Previous topic" })).toBeDisabled();
      expect(screen.getByRole("button", { name: "Next topic" })).toBeDisabled();
    });
  });

  describe("phone full-screen reader", () => {
    beforeEach(() => mockMatchMedia(false));

    it("opens a modal dialog from a list item, focuses the heading, locks scroll, and Back closes it and refocuses the item", async () => {
      await renderLoaded();
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(item("t1"));
      const dialog = await screen.findByRole("dialog", { name: "Topic reader" });
      expect(dialog).toHaveAttribute("aria-modal", "true");
      expect(screen.queryByRole("region", { name: "Selected topic" })).toBeNull();
      expect(within(dialog).getByRole("heading", { name: "Root A", level: 2 })).toHaveFocus();
      expect(document.body.style.overflow).toBe("hidden");
      expect(within(dialog).getByRole("button", { name: "Child B" })).toBeInTheDocument();

      fireEvent.click(within(dialog).getByRole("button", { name: "Back to topics" }));
      expect(screen.queryByRole("dialog")).toBeNull();
      expect(document.body.style.overflow).toBe("");
      await waitFor(() => expect(item("t1")).toHaveFocus());
    });

    it("Escape closes it and Edit requests edit mode", async () => {
      await renderLoaded();
      fireEvent.click(item("t3"));
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("dialog")).toBeNull();
      fireEvent.click(item("t3"));
      fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Edit" }));
      expect(onRequestEdit).toHaveBeenCalledWith("t3");
    });

    it("Previous/Next move through the list inside the dialog", async () => {
      await renderLoaded();
      fireEvent.click(item("t3"));
      const dialog = await screen.findByRole("dialog");
      fireEvent.click(within(dialog).getByRole("button", { name: "Next topic" }));
      expect(within(screen.getByRole("dialog")).getByRole("heading", { name: "Root A", level: 2 })).toBeInTheDocument();
    });
  });

  it("shows the empty state when there are no topics", async () => {
    a.getTopics.mockResolvedValue([]);
    render(<Harness />);
    expect(await screen.findByText("No topics yet")).toBeInTheDocument();
  });

  it("applies a topicId deep link: selects the topic, scrolls to it and highlights its list item", async () => {
    await renderLoaded("t2");
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    expect(reader().getByRole("heading", { name: "Child B", level: 2 })).toBeInTheDocument();
    await waitFor(() => expect(item("t2")).toHaveClass("ring-2"));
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
    await waitFor(() => expect(rows()).toHaveLength(3));
  });

  it("keeps rendering when loading fails", async () => {
    const spy = jest.spyOn(console, "error").mockImplementation(() => {});
    a.getTopics.mockRejectedValue(new Error("down"));
    render(<Harness />);
    expect(await screen.findByText("No topics yet")).toBeInTheDocument();
    spy.mockRestore();
  });
});
