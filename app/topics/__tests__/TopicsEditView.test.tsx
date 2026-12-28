import { useState } from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import TopicsEditView from "@/app/topics/TopicsEditView";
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
jest.mock("@/app/components/RichTextEditor", () => ({
  __esModule: true,
  default: ({ content, onChange }: { content: string; onChange: (h: string) => void }) => (
    <textarea data-testid="rte" value={content} onChange={(e) => onChange(e.target.value)} />
  ),
}));
jest.mock("@/app/components/ShareTopicsModal", () => ({
  __esModule: true,
  default: ({ isOpen, selectedTopicIds }: { isOpen: boolean; selectedTopicIds: string[] }) =>
    isOpen ? <div data-testid="share-modal">{selectedTopicIds.join(",")}</div> : null,
}));

const a = actions as unknown as Record<string, jest.Mock>;

const topics = [
  { _id: "t1", title: "Root A", description: "<p>Alpha</p>", linkedTopics: ["t2"], subjectId: "s1", createdAt: new Date("2024-01-02"), updatedAt: new Date("2024-02-03T10:00:00Z") },
  { _id: "t2", title: "Child B", description: "<p>Beta</p>", linkedTopics: ["t1"], parentTopicId: "t1" },
  { _id: "t3", title: "Loose C", description: "", linkedTopics: [] },
];
const subjects = [{ _id: "s1", title: "Math", description: "Numbers", color: "#6366f1" }];

const onSelected = jest.fn();
const onConsumed = jest.fn();

function Harness({
  selectedTopicId = null,
  initialAction = null,
}: {
  selectedTopicId?: string | null;
  initialAction?: "new" | null;
}) {
  const [q, setQ] = useState("");
  const [f, setF] = useState<string | null>(null);
  return (
    <TopicsEditView
      searchQuery={q}
      onSearchQueryChange={setQ}
      activeSubjectFilter={f}
      onActiveSubjectFilterChange={setF}
      selectedTopicId={selectedTopicId}
      onSelectedTopicIdChange={onSelected}
      initialAction={initialAction}
      onActionConsumed={onConsumed}
    />
  );
}

async function renderLoaded(props: Parameters<typeof Harness>[0] = {}) {
  render(<Harness {...props} />);
  await screen.findByRole("button", { name: "New topic" });
  await waitFor(() => expect(screen.queryByText("Loading...")).toBeNull());
}

const mockMatchMedia = (matches: boolean) =>
  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: (query: string) => ({ matches, media: query, addEventListener: jest.fn(), removeEventListener: jest.fn() }),
  });

// The navigator's sr-only "Subject" select; the editor has its own "Subject" field once a topic is open.
const subjectSelect = () =>
  within(screen.getByRole("complementary", { name: "Topic navigator" })).getByLabelText("Subject");
const openMenu = () => fireEvent.click(screen.getByRole("button", { name: "Subject options" }));
const openInfo = () => fireEvent.click(screen.getByRole("button", { name: "Info" }));
const drawer = () => within(screen.getByRole("complementary", { name: "Topic info" }));
const tree = () => screen.getByRole("tree");
const openTopic = (name: string) => fireEvent.click(within(tree()).getByText(name));

const field = (fd: FormData, k: string) => fd.get(k);

beforeEach(() => {
  jest.resetAllMocks();
  a.getTopics.mockResolvedValue(topics);
  a.getSubjects.mockResolvedValue(subjects);
  a.getTopic.mockImplementation(async (id: string) => topics.find((t) => t._id === id) ?? null);
  window.confirm = jest.fn(() => true);
  window.localStorage.clear();
  // @ts-expect-error jsdom has no matchMedia: the hook defaults to desktop
  delete window.matchMedia;
});

describe("TopicsEditView", () => {
  it("shows the header without chips, the navigator with direct counts and one stat line", async () => {
    await renderLoaded();
    expect(screen.getByRole("heading", { name: "Topics", level: 1 })).toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Topic statistics" })).toBeNull();
    expect(screen.getAllByText("1 subject · 3 topics · 2 root · 2 linked")).toHaveLength(1);
    const select = subjectSelect();
    expect(within(select).getAllByRole("option").map((o) => o.textContent)).toEqual([
      "All topics (3)",
      "Math (1)", // direct only
      "Unassigned (2)",
    ]);
    expect(screen.queryByRole("button", { name: "Add Subject" })).toBeNull(); // inside the closed menu
  });

  it("is two columns (no context aside) with a 264px navigator, no hero and no max-w-7xl", async () => {
    const { container } = render(<Harness />);
    await screen.findByRole("button", { name: "New topic" });
    expect(container.querySelector(".max-w-7xl")).toBeNull();
    expect(screen.queryByText("Topic Manager")).toBeNull();
    expect(screen.queryByRole("complementary", { name: "Topic context" })).toBeNull();
    expect(screen.getByRole("complementary", { name: "Topic navigator" })).toBeInTheDocument();
    expect(screen.getByRole("main")).toBeInTheDocument();
    expect(container.querySelector(".lg\\:grid-cols-\\[264px_minmax\\(0\\,1fr\\)\\]")).not.toBeNull();
    expect(container.innerHTML).toContain("lg:h-[calc(100dvh-7.25rem)]");
  });

  it("creates a topic through the inline editor (no dialog)", async () => {
    a.createTopic.mockResolvedValue({ success: true });
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "New topic" }));
    expect(screen.getByRole("heading", { name: "New topic" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getAllByLabelText("Subject")).toHaveLength(2); // navigator filter + editor field
    expect(screen.getByLabelText("Parent topic")).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Fresh" } });
    fireEvent.change(screen.getByTestId("rte"), { target: { value: "<p>d</p>" } });
    fireEvent.click(screen.getByRole("button", { name: "Create topic" }));
    await screen.findByText("Topic created successfully!");
    const fd = a.createTopic.mock.calls[0][0] as FormData;
    expect(field(fd, "title")).toBe("Fresh");
    expect(field(fd, "description")).toBe("<p>d</p>");
    expect(field(fd, "parentTopicId")).toBe("");
  });

  it("shows the error text when a mutation fails", async () => {
    a.createTopic.mockResolvedValue({ success: false, error: "Nope, failed" });
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "New topic" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "X" } });
    fireEvent.click(screen.getByRole("button", { name: "Create topic" }));
    expect(await screen.findByText("Nope, failed")).toBeInTheDocument();
  });

  it("selects a topic into the editor and updates it", async () => {
    a.updateTopic.mockResolvedValue({ success: true });
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Root A2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await screen.findByText("Topic updated successfully!");
    expect(a.updateTopic.mock.calls[0][0]).toBe("t1");
    expect(field(a.updateTopic.mock.calls[0][1], "title")).toBe("Root A2");
  });

  it("shows why the server rejected a save", async () => {
    a.updateTopic.mockResolvedValue({ success: false, error: "A topic cannot be moved under one of its subtopics" });
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Root A2" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByText("A topic cannot be moved under one of its subtopics")).toBeInTheDocument();
  });

  it("tracks unsaved changes, Discard restores the saved values", async () => {
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    expect(screen.queryByText("Unsaved changes")).toBeNull();
    expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Changed" } });
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Discard" })).toBeEnabled();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.getByLabelText("Title")).toHaveValue("Root A");
    expect(screen.queryByText("Unsaved changes")).toBeNull();
  });

  it("asks before switching topic with unsaved changes; cancelling keeps the current topic", async () => {
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Changed" } });
    (window.confirm as jest.Mock).mockReturnValueOnce(false);
    openTopic("Loose C");
    expect(window.confirm).toHaveBeenCalledWith("Discard unsaved changes?");
    expect(screen.getByLabelText("Title")).toHaveValue("Changed");
    openTopic("Loose C"); // confirm returns true now
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Loose C"));
  });

  it("does not ask when switching with no changes", async () => {
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    openTopic("Loose C");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Loose C"));
    expect(window.confirm).not.toHaveBeenCalled();
  });

  it("shows Last updated in the footer and Created/Updated in the Info drawer, never Shared with", async () => {
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    expect(screen.getByText(/^Last updated /)).toBeInTheDocument();
    openInfo();
    const details = within(screen.getByRole("heading", { name: "Details" }).closest("section")!);
    expect(details.getByText("Created")).toBeInTheDocument();
    expect(details.getByText("Updated")).toBeInTheDocument();
    expect(details.getByText(new Date("2024-01-02").toLocaleDateString())).toBeInTheDocument();
    expect(screen.queryByText(/Shared with/i)).toBeNull();

    openTopic("Loose C"); // no timestamps
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Loose C"));
    expect(screen.queryByText(/^Last updated /)).toBeNull();
  });

  it("deletes a topic after confirmation", async () => {
    a.deleteTopic.mockResolvedValue({ success: true });
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    openInfo();
    a.getTopic.mockResolvedValue(null); // the topic no longer exists
    fireEvent.click(screen.getByRole("button", { name: "Delete topic" }));
    await screen.findByText("Topic deleted successfully!");
    expect(window.confirm).toHaveBeenCalledWith(
      "Delete this topic and its 1 subtopic? Notes attached to them will also be deleted. This cannot be undone."
    );
    expect(a.deleteTopic).toHaveBeenCalledWith("t1");
    await waitFor(() => expect(screen.queryByLabelText("Title")).toBeNull());
  });

  it("counts subtopics at every depth in the delete confirmation", async () => {
    a.getTopics.mockResolvedValue([...topics, { _id: "t4", title: "Grandchild D", linkedTopics: [], parentTopicId: "t2" }]);
    (window.confirm as jest.Mock).mockReturnValue(false);
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    openInfo();
    fireEvent.click(screen.getByRole("button", { name: "Delete topic" }));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("its 2 subtopics?"));
    expect(a.deleteTopic).not.toHaveBeenCalled();
  });

  it("does not mention subtopics when there are none", async () => {
    (window.confirm as jest.Mock).mockReturnValue(false);
    await renderLoaded();
    openTopic("Loose C");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Loose C"));
    openInfo();
    fireEvent.click(screen.getByRole("button", { name: "Delete topic" }));
    expect(window.confirm).toHaveBeenCalledWith(
      "Delete this topic? Notes attached to it will also be deleted. This cannot be undone."
    );
  });

  it("clears the editor when a subtopic of the deleted topic was opened while deleting", async () => {
    let finish: (r: { success: boolean }) => void = () => {};
    a.deleteTopic.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    openInfo();
    fireEvent.click(screen.getByRole("button", { name: "Delete topic" }));
    openTopic("Child B");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Child B"));
    a.getTopic.mockResolvedValue(null); // the whole subtree no longer exists
    finish({ success: true });
    await screen.findByText("Topic deleted successfully!");
    await waitFor(() => expect(screen.queryByLabelText("Title")).toBeNull());
  });

  it("does not delete when the confirmation is declined", async () => {
    (window.confirm as jest.Mock).mockReturnValue(false);
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    openInfo();
    fireEvent.click(screen.getByRole("button", { name: "Delete topic" }));
    expect(a.deleteTopic).not.toHaveBeenCalled();
  });

  it("lists linked topics, unlinks, and links through the search combobox (unlinked, non-self only)", async () => {
    a.linkTopics.mockResolvedValue({ success: true });
    a.unlinkTopics.mockResolvedValue({ success: true });
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    expect(screen.getByRole("button", { name: "Unlink Child B" })).toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Link another topic" })).toBeNull(); // behind "+ Link"

    fireEvent.click(screen.getByRole("button", { name: "+ Link" }));
    const combo = screen.getByRole("combobox", { name: "Link another topic" });
    expect(combo).toHaveFocus();
    fireEvent.focus(combo);
    const options = within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Loose C"]); // not Root A (self) and not Child B (already linked)
    fireEvent.mouseDown(screen.getByRole("option", { name: "Loose C" }));
    await waitFor(() => expect(a.linkTopics).toHaveBeenCalledWith("t1", "t3"));
    await screen.findByText("Topics linked successfully!");
    expect(screen.queryByRole("combobox", { name: "Link another topic" })).toBeNull(); // closed after the pick

    fireEvent.click(await screen.findByRole("button", { name: "Unlink Child B" }));
    await waitFor(() => expect(a.unlinkTopics).toHaveBeenCalledWith("t1", "t2"));
    await screen.findByText("Topics unlinked successfully!");
  });

  it("keeps unsaved edits when a link action refreshes the topic", async () => {
    a.linkTopics.mockResolvedValue({ success: true });
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Draft" } });
    fireEvent.click(screen.getByRole("button", { name: "+ Link" }));
    fireEvent.focus(screen.getByRole("combobox", { name: "Link another topic" }));
    fireEvent.mouseDown(screen.getByRole("option", { name: "Loose C" }));
    await screen.findByText("Topics linked successfully!");
    expect(screen.getByLabelText("Title")).toHaveValue("Draft");
  });

  it("lists sub-topics and Add sub-topic opens create mode with the parent prefilled", async () => {
    a.createTopic.mockResolvedValue({ success: true });
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    openInfo();
    const sub = within(screen.getByRole("heading", { name: /Sub-topics/ }).closest("section")!);
    expect(sub.getByText("Child B")).toBeInTheDocument();
    fireEvent.click(sub.getByRole("button", { name: "Add sub-topic" }));
    expect(screen.getByRole("heading", { name: "New topic" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Grandchild" } });
    fireEvent.click(screen.getByRole("button", { name: "Create topic" }));
    await screen.findByText("Topic created successfully!");
    const fd = a.createTopic.mock.calls[0][0] as FormData;
    expect(field(fd, "parentTopicId")).toBe("t1");
    expect(field(fd, "subjectId")).toBe("s1");
  });

  it("excludes the topic itself and its descendants from the parent options", async () => {
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.click(screen.getByLabelText("Parent topic"));
    const dropdown = within(screen.getByLabelText("Search parent topics").closest("div.absolute") as HTMLElement);
    expect(dropdown.getByText("Loose C")).toBeInTheDocument();
    expect(dropdown.queryByText("Root A")).toBeNull();
    expect(dropdown.queryByText("Child B")).toBeNull();
  });

  it("creates a subject through the Subject options menu", async () => {
    a.createSubject.mockResolvedValue({ success: true });
    await renderLoaded();
    const trigger = screen.getByRole("button", { name: "Subject options" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    openMenu();
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    expect(screen.queryByRole("menuitem", { name: "Edit subject" })).toBeNull(); // no real subject selected
    fireEvent.click(screen.getByRole("menuitem", { name: "Add Subject" }));
    expect(screen.getByRole("dialog", { name: "Create New Subject" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Subject Title/), { target: { value: "Physics" } });
    fireEvent.click(screen.getByRole("button", { name: "Color Red" }));
    expect(screen.getByRole("button", { name: "Color Red" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Create Subject" }));
    await screen.findByText("Subject created successfully!");
    expect(field(a.createSubject.mock.calls[0][0], "title")).toBe("Physics");
    expect(field(a.createSubject.mock.calls[0][0], "color")).toBe("#ef4444");
  });

  it("edits and deletes a subject from the menu and from the subject panel", async () => {
    a.updateSubject.mockResolvedValue({ success: true });
    a.deleteSubject.mockResolvedValue({ success: true });
    await renderLoaded();

    fireEvent.change(subjectSelect(), { target: { value: "s1" } });
    await screen.findByText("Topics in this Subject");
    fireEvent.click(screen.getByTitle("Edit"));
    expect(screen.getByText("Edit Subject")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Update Subject" }));
    await screen.findByText("Subject updated successfully!");
    expect(a.updateSubject.mock.calls[0][0]).toBe("s1");

    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Edit subject" }));
    expect(screen.getByText("Edit Subject")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Delete subject" }));
    await screen.findByText("Subject deleted successfully!");
    expect(window.confirm).toHaveBeenCalledWith(
      "Are you sure you want to delete this subject? Topics under this subject will become unassigned."
    );
    expect(a.deleteSubject).toHaveBeenCalledWith("s1");

    fireEvent.change(subjectSelect(), { target: { value: "s1" } });
    fireEvent.click(screen.getByTitle("Delete"));
    await waitFor(() => expect(a.deleteSubject).toHaveBeenCalledTimes(2));
  });

  it("closes the Subject options menu with Escape and returns focus to its button", async () => {
    await renderLoaded();
    openMenu();
    fireEvent.keyDown(screen.getByRole("menuitem", { name: "Add Subject" }), { key: "Escape" });
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.getByRole("button", { name: "Subject options" })).toHaveFocus();
  });

  it("closes the subject dialog with Escape", async () => {
    await renderLoaded();
    openMenu();
    fireEvent.click(screen.getByRole("menuitem", { name: "Add Subject" }));
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("selects topics with checkboxes and opens the share modal with their ids", async () => {
    await renderLoaded();
    expect(screen.queryByRole("button", { name: /^Share/ })).toBeNull();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Loose C" }));
    fireEvent.click(screen.getByRole("button", { name: "Share 1 Topic" }));
    expect(screen.getByTestId("share-modal")).toHaveTextContent("t3");
  });

  it("clicking a checkbox does not select the row", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Root A" }));
    expect(screen.getByText("Select a Topic")).toBeInTheDocument();
  });

  it("toggles Select all / Deselect all over the filtered topics", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "Select all" }));
    expect(screen.getByRole("button", { name: "Share 3 Topics" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Deselect all" }));
    expect(screen.queryByRole("button", { name: /^Share/ })).toBeNull();
  });

  it("filters the tree by search and the subject select", async () => {
    await renderLoaded();
    fireEvent.change(screen.getByLabelText("Search topics"), { target: { value: "loose" } });
    expect(within(tree()).getAllByRole("treeitem")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(within(tree()).getAllByRole("treeitem")).toHaveLength(3);
    fireEvent.change(subjectSelect(), { target: { value: "unassigned" } });
    expect(subjectSelect()).toHaveValue("unassigned");
    expect(within(tree()).getAllByRole("treeitem")).toHaveLength(1); // Loose C only (Child B inherits Math)
  });

  it("applies a topicId deep link via getTopic", async () => {
    await renderLoaded({ selectedTopicId: "t2" });
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Child B"));
    expect(a.getTopic).toHaveBeenCalledWith("t2");
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith("t2"));
  });

  it("ignores an unknown topicId without an error banner", async () => {
    await renderLoaded({ selectedTopicId: "nope" });
    await waitFor(() => expect(a.getTopic).toHaveBeenCalledWith("nope"));
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith(null));
    expect(screen.getByText("Select a Topic")).toBeInTheDocument();
    expect(screen.queryByText(/failed/i)).toBeNull();
  });

  it("ignores a topicId that makes getTopic throw", async () => {
    a.getTopic.mockRejectedValue(new Error("bad id"));
    await renderLoaded({ selectedTopicId: "bad" });
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith(null));
    expect(screen.getByText("Select a Topic")).toBeInTheDocument();
  });

  it("opens the create form once for initialAction=new", async () => {
    render(<Harness initialAction="new" />);
    expect(await screen.findByRole("heading", { name: "New topic" })).toBeInTheDocument();
    expect(onConsumed).toHaveBeenCalledTimes(1);
  });

  it("shows a loading state while topics are fetched", async () => {
    let resolve!: (v: unknown) => void;
    a.getTopics.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<Harness />);
    expect(await screen.findByText("Loading...")).toBeInTheDocument();
    resolve(topics);
    await waitFor(() => expect(screen.queryByText("Loading...")).toBeNull());
  });

  it("shows an error when loading fails", async () => {
    a.getTopics.mockRejectedValue(new Error("boom"));
    render(<Harness />);
    expect(await screen.findByText("Failed to load topics")).toBeInTheDocument();
  });

  it("shows the empty tree state when there are no topics", async () => {
    a.getTopics.mockResolvedValue([]);
    a.getSubjects.mockResolvedValue([]);
    render(<Harness />);
    expect(await screen.findByText("No topics in this view")).toBeInTheDocument();
    expect(screen.getByText("Select a Topic")).toBeInTheDocument();
  });

  describe("subject selection", () => {
    it("only filters: the open topic stays, no confirm even when dirty", async () => {
      await renderLoaded();
      openTopic("Root A");
      await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
      fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Dirty" } });
      fireEvent.change(subjectSelect(), { target: { value: "s1" } });
      expect(window.confirm).not.toHaveBeenCalled();
      expect(screen.getByLabelText("Title")).toHaveValue("Dirty");
      expect(screen.queryByText("Topics in this Subject")).toBeNull();
      expect(within(tree()).getAllByRole("treeitem")).toHaveLength(2); // Root A + Child B inherit Math
    });

    it("shows the subject panel only with a real subject and nothing open, else Select a Topic", async () => {
      await renderLoaded();
      expect(screen.getByText("Select a Topic")).toBeInTheDocument();
      fireEvent.change(subjectSelect(), { target: { value: "unassigned" } });
      expect(screen.getByText("Select a Topic")).toBeInTheDocument();
      fireEvent.change(subjectSelect(), { target: { value: "s1" } });
      expect(screen.getByText("Topics in this Subject")).toBeInTheDocument();
      expect(screen.queryByText("Select a Topic")).toBeNull();
    });

    it("the breadcrumb subject button leaves the topic and shows that subject's panel", async () => {
      await renderLoaded();
      openTopic("Root A");
      await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
      fireEvent.click(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByRole("button", { name: "Math" }));
      await screen.findByText("Topics in this Subject");
      expect(subjectSelect()).toHaveValue("s1");
    });
  });

  describe("navigator collapse and expand editor", () => {
    it("collapses, remembers it, and a remount starts collapsed", async () => {
      const { unmount } = render(<Harness />);
      await screen.findByRole("button", { name: "New topic" });
      await waitFor(() => expect(screen.queryByText("Loading...")).toBeNull());
      fireEvent.click(screen.getByRole("button", { name: "Collapse navigator" }));
      expect(screen.queryByRole("tree")).toBeNull();
      const expand = screen.getByRole("button", { name: "Expand navigator" });
      expect(expand).toHaveAttribute("aria-expanded", "false");
      expect(expand).toHaveFocus();
      expect(window.localStorage.getItem("denotes.topics.navCollapsed")).toBe("1");
      const { container } = { container: document.body };
      expect(container.innerHTML).toContain("lg:grid-cols-[56px_minmax(0,1fr)]");
      unmount();

      render(<Harness />);
      expect(await screen.findByRole("button", { name: "Expand navigator" })).toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: "Expand navigator" }));
      expect(window.localStorage.getItem("denotes.topics.navCollapsed")).toBe("0");
    });

    it("does not crash when localStorage throws", async () => {
      jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
        throw new Error("denied");
      });
      jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
        throw new Error("denied");
      });
      await renderLoaded();
      fireEvent.click(screen.getByRole("button", { name: "Collapse navigator" }));
      expect(screen.getByRole("button", { name: "Expand navigator" })).toBeInTheDocument();
      jest.restoreAllMocks();
    });

    it("has no collapse control and no Expand editor on phone widths", async () => {
      mockMatchMedia(false);
      await renderLoaded();
      expect(screen.queryByRole("button", { name: "Collapse navigator" })).toBeNull();
      openTopic("Root A");
      await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
      await waitFor(() => expect(screen.queryByRole("button", { name: "Expand editor" })).toBeNull());
      expect(screen.getByRole("button", { name: "Hide tree" })).toHaveAttribute("aria-expanded", "true");
    });

    it("Expand editor removes the navigator and Show navigator restores it", async () => {
      await renderLoaded();
      openTopic("Root A");
      await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
      const toggle = screen.getByRole("button", { name: "Expand editor" });
      expect(toggle).toHaveAttribute("aria-pressed", "false");
      fireEvent.click(toggle);
      expect(screen.queryByRole("complementary", { name: "Topic navigator" })).toBeNull();
      expect(document.body.innerHTML).toContain("lg:grid-cols-[minmax(0,1fr)]");
      const back = screen.getByRole("button", { name: "Show navigator" });
      expect(back).toHaveAttribute("aria-pressed", "true");
      fireEvent.click(back);
      expect(screen.getByRole("complementary", { name: "Topic navigator" })).toBeInTheDocument();
    });
  });

  describe("Info drawer", () => {
    it("opens on Info, focuses its heading, shows sub-topics and returns focus on Escape and Close", async () => {
      await renderLoaded();
      openTopic("Root A");
      await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
      const info = screen.getByRole("button", { name: "Info" });
      expect(info).toHaveAttribute("aria-expanded", "false");
      expect(screen.queryByRole("complementary", { name: "Topic info" })).toBeNull();
      fireEvent.click(info);
      expect(info).toHaveAttribute("aria-expanded", "true");
      expect(drawer().getByRole("heading", { name: "Topic info" })).toHaveFocus();
      expect(drawer().getByRole("button", { name: "Child B" })).toBeInTheDocument();
      fireEvent.keyDown(document, { key: "Escape" });
      expect(screen.queryByRole("complementary", { name: "Topic info" })).toBeNull();
      expect(info).toHaveFocus();
      fireEvent.click(info);
      fireEvent.click(drawer().getByRole("button", { name: "Close" }));
      expect(info).toHaveFocus();
    });

    it("opening a sub-topic from the drawer asks to discard unsaved changes", async () => {
      await renderLoaded();
      openTopic("Root A");
      await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
      fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Dirty" } });
      openInfo();
      (window.confirm as jest.Mock).mockReturnValueOnce(false);
      fireEvent.click(drawer().getByRole("button", { name: "Child B" }));
      expect(window.confirm).toHaveBeenCalledWith("Discard unsaved changes?");
      expect(screen.getByLabelText("Title")).toHaveValue("Dirty");
    });

    it("has no Info button while creating, and Add sub-topic closes the drawer", async () => {
      await renderLoaded();
      fireEvent.click(screen.getByRole("button", { name: "New topic" }));
      expect(screen.queryByRole("button", { name: "Info" })).toBeNull();
      openTopic("Root A");
      await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
      openInfo();
      fireEvent.click(drawer().getByRole("button", { name: "Add sub-topic" }));
      expect(screen.getByRole("heading", { name: "New topic" })).toBeInTheDocument();
      expect(screen.queryByRole("complementary", { name: "Topic info" })).toBeNull();
    });
  });

  it("top bar: Discard, Save and the unsaved tag; Cancel and Create topic while creating", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "New topic" }));
    expect(screen.getByRole("button", { name: "Cancel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create topic" })).toHaveAttribute("type", "submit");
  });

  it("pressing Enter in the link search does not submit the editor form", async () => {
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.click(screen.getByRole("button", { name: "+ Link" }));
    fireEvent.change(screen.getByRole("combobox", { name: "Link another topic" }), { target: { value: "zzz" } });
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Link another topic" }), { key: "Enter" });
    expect(a.updateTopic).not.toHaveBeenCalled();
  });

  it("Escape in the link search closes it and returns focus to + Link", async () => {
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    const trigger = screen.getByRole("button", { name: "+ Link" });
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(screen.getByRole("combobox", { name: "Link another topic" }), { key: "Escape" });
    expect(screen.queryByRole("combobox", { name: "Link another topic" })).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("a chip opens the linked topic", async () => {
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.click(screen.getByRole("button", { name: "Child B" }));
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Child B"));
  });
});
