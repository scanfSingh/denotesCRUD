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

const tree = () => screen.getByRole("tree");
const openTopic = (name: string) => fireEvent.click(within(tree()).getByText(name));

const field = (fd: FormData, k: string) => fd.get(k);

beforeEach(() => {
  jest.resetAllMocks();
  a.getTopics.mockResolvedValue(topics);
  a.getSubjects.mockResolvedValue(subjects);
  a.getTopic.mockImplementation(async (id: string) => topics.find((t) => t._id === id) ?? null);
  window.confirm = jest.fn(() => true);
});

describe("TopicsEditView", () => {
  it("shows the header with stat chips and subject rail with direct-subject counts and Unassigned", async () => {
    await renderLoaded();
    expect(screen.getByRole("heading", { name: "Topics", level: 1 })).toBeInTheDocument();
    const chips = within(screen.getByRole("list", { name: "Topic statistics" }));
    expect(chips.getByText("1 subject")).toBeInTheDocument();
    expect(chips.getByText("3 topics")).toBeInTheDocument();
    expect(chips.getByText("2 root")).toBeInTheDocument();
    expect(chips.getByText("2 linked")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Math/ })).toHaveTextContent("1"); // direct only
    expect(screen.getByRole("button", { name: /Unassigned/ })).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: /^All/ })).toHaveTextContent("3");
    expect(screen.getByRole("button", { name: /Add Subject/ })).toBeInTheDocument();
  });

  it("has no hero, no max-w-7xl wrapper and the responsive column grid", async () => {
    const { container } = render(<Harness />);
    await screen.findByRole("button", { name: "New topic" });
    expect(container.querySelector(".max-w-7xl")).toBeNull();
    expect(screen.queryByText("Topic Manager")).toBeNull();
    expect(container.querySelector(".xl\\:grid-cols-\\[300px_minmax\\(0\\,1fr\\)_320px\\]")).not.toBeNull();
    expect(container.querySelector(".lg\\:grid-cols-\\[300px_minmax\\(0\\,1fr\\)\\]")).not.toBeNull();
  });

  it("creates a topic through the inline editor (no dialog)", async () => {
    a.createTopic.mockResolvedValue({ success: true });
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: "New topic" }));
    expect(screen.getByRole("heading", { name: "New topic" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByLabelText("Subject")).toBeInTheDocument();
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

  it("shows Last updated in the footer and Created/Updated in Details, never Shared with", async () => {
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    expect(screen.getByText(/^Last updated /)).toBeInTheDocument();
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
    fireEvent.click(screen.getByRole("button", { name: "Delete topic" }));
    await screen.findByText("Topic deleted successfully!");
    expect(window.confirm).toHaveBeenCalledWith("Are you sure you want to delete this topic?");
    expect(a.deleteTopic).toHaveBeenCalledWith("t1");
  });

  it("does not delete when the confirmation is declined", async () => {
    (window.confirm as jest.Mock).mockReturnValue(false);
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.click(screen.getByRole("button", { name: "Delete topic" }));
    expect(a.deleteTopic).not.toHaveBeenCalled();
  });

  it("lists linked topics, unlinks, and links through the search combobox (unlinked, non-self only)", async () => {
    a.linkTopics.mockResolvedValue({ success: true });
    a.unlinkTopics.mockResolvedValue({ success: true });
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    const linked = within(screen.getByRole("heading", { name: /Linked topics/ }).closest("section")!);
    expect(linked.getByText("Child B")).toBeInTheDocument();

    const combo = screen.getByRole("combobox", { name: "Link another topic" });
    fireEvent.focus(combo);
    const options = within(screen.getByRole("listbox")).getAllByRole("option").map((o) => o.textContent);
    expect(options).toEqual(["Loose C"]); // not Root A (self) and not Child B (already linked)
    fireEvent.mouseDown(screen.getByRole("option", { name: "Loose C" }));
    await waitFor(() => expect(a.linkTopics).toHaveBeenCalledWith("t1", "t3"));

    fireEvent.click(await screen.findByRole("button", { name: "Unlink Child B" }));
    await waitFor(() => expect(a.unlinkTopics).toHaveBeenCalledWith("t1", "t2"));
  });

  it("keeps unsaved edits when a link action refreshes the topic", async () => {
    a.linkTopics.mockResolvedValue({ success: true });
    await renderLoaded();
    openTopic("Root A");
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Draft" } });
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

  it("creates, edits and deletes a subject", async () => {
    a.createSubject.mockResolvedValue({ success: true });
    a.updateSubject.mockResolvedValue({ success: true });
    a.deleteSubject.mockResolvedValue({ success: true });
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: /Add Subject/ }));
    expect(screen.getByRole("dialog", { name: "Create New Subject" })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/Subject Title/), { target: { value: "Physics" } });
    fireEvent.click(screen.getByRole("button", { name: "Color Red" }));
    expect(screen.getByRole("button", { name: "Color Red" })).toHaveAttribute("aria-pressed", "true");
    fireEvent.click(screen.getByRole("button", { name: "Create Subject" }));
    await screen.findByText("Subject created successfully!");
    expect(field(a.createSubject.mock.calls[0][0], "title")).toBe("Physics");
    expect(field(a.createSubject.mock.calls[0][0], "color")).toBe("#ef4444");

    fireEvent.click(screen.getByRole("button", { name: /Math/ }));
    await screen.findByText("Topics in this Subject");
    fireEvent.click(screen.getByTitle("Edit"));
    expect(screen.getByText("Edit Subject")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Update Subject" }));
    await screen.findByText("Subject updated successfully!");
    expect(a.updateSubject.mock.calls[0][0]).toBe("s1");

    fireEvent.click(screen.getByTitle("Delete"));
    await screen.findByText("Subject deleted successfully!");
    expect(a.deleteSubject).toHaveBeenCalledWith("s1");
  });

  it("closes the subject dialog with Escape", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("button", { name: /Add Subject/ }));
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

  it("filters the tree by search and the subject rail", async () => {
    await renderLoaded();
    fireEvent.change(screen.getByLabelText("Search topics"), { target: { value: "loose" } });
    expect(within(tree()).getAllByRole("treeitem")).toHaveLength(1);
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(within(tree()).getAllByRole("treeitem")).toHaveLength(3);
    fireEvent.click(screen.getByRole("button", { name: /Unassigned/ }));
    expect(screen.getByRole("button", { name: /Unassigned/ })).toHaveAttribute("aria-pressed", "true");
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
});
