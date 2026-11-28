import { useState } from "react";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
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
  { _id: "t1", title: "Root A", description: "<p>Alpha</p>", linkedTopics: ["t2"], subjectId: "s1", createdAt: new Date("2024-01-02") },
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
  await screen.findByText("New Topic");
  await waitFor(() => expect(screen.queryByText("Loading...")).toBeNull());
}

const field = (fd: FormData, k: string) => fd.get(k);

beforeEach(() => {
  jest.resetAllMocks();
  a.getTopics.mockResolvedValue(topics);
  a.getSubjects.mockResolvedValue(subjects);
  a.getTopic.mockImplementation(async (id: string) => topics.find((t) => t._id === id) ?? null);
  window.confirm = jest.fn(() => true);
});

describe("TopicsEditView", () => {
  it("shows stats and subject tabs with direct-subject counts and Unassigned", async () => {
    await renderLoaded();
    expect(screen.getByText("Subjects").parentElement).toHaveTextContent("1");
    expect(screen.getByText("Total Topics").parentElement).toHaveTextContent("3");
    expect(screen.getByRole("button", { name: /Math/ })).toHaveTextContent("1"); // direct only
    expect(screen.getByRole("button", { name: /Unassigned/ })).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: /Add Subject/ })).toBeInTheDocument();
  });

  it("creates a topic through the form", async () => {
    a.createTopic.mockResolvedValue({ success: true });
    await renderLoaded();
    fireEvent.click(screen.getByText("New Topic"));
    expect(screen.getByRole("heading", { name: "Create New Topic" })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Enter topic title"), { target: { value: "Fresh" } });
    fireEvent.change(screen.getByTestId("rte"), { target: { value: "<p>d</p>" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Topic" }));
    await screen.findByText("Topic created successfully!");
    const fd = a.createTopic.mock.calls[0][0] as FormData;
    expect(field(fd, "title")).toBe("Fresh");
    expect(field(fd, "description")).toBe("<p>d</p>");
  });

  it("shows the error text when a mutation fails", async () => {
    a.createTopic.mockResolvedValue({ success: false, error: "Nope, failed" });
    await renderLoaded();
    fireEvent.click(screen.getByText("New Topic"));
    fireEvent.change(screen.getByPlaceholderText("Enter topic title"), { target: { value: "X" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Topic" }));
    expect(await screen.findByText("Nope, failed")).toBeInTheDocument();
  });

  it("selects a topic and updates it", async () => {
    a.updateTopic.mockResolvedValue({ success: true });
    await renderLoaded();
    fireEvent.click(screen.getByText("Root A"));
    expect(await screen.findByRole("heading", { name: "Root A", level: 2 })).toBeInTheDocument();
    fireEvent.click(screen.getByTitle("Edit"));
    expect(screen.getByText("Edit Topic")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Enter topic title"), { target: { value: "Root A2" } });
    fireEvent.click(screen.getByRole("button", { name: "Update Topic" }));
    await screen.findByText("Topic updated successfully!");
    expect(a.updateTopic.mock.calls[0][0]).toBe("t1");
    expect(field(a.updateTopic.mock.calls[0][1], "title")).toBe("Root A2");
  });

  it("deletes a topic after confirmation", async () => {
    a.deleteTopic.mockResolvedValue({ success: true });
    await renderLoaded();
    fireEvent.click(screen.getByText("Root A"));
    await screen.findByRole("heading", { name: "Root A", level: 2 });
    fireEvent.click(screen.getByTitle("Delete"));
    await screen.findByText("Topic deleted successfully!");
    expect(window.confirm).toHaveBeenCalled();
    expect(a.deleteTopic).toHaveBeenCalledWith("t1");
  });

  it("links and unlinks topics", async () => {
    a.linkTopics.mockResolvedValue({ success: true });
    a.unlinkTopics.mockResolvedValue({ success: true });
    await renderLoaded();
    fireEvent.click(screen.getByText("Root A"));
    await screen.findByRole("heading", { name: "Root A", level: 2 });
    fireEvent.change(screen.getByDisplayValue("Select a topic to link..."), { target: { value: "t3" } });
    await waitFor(() => expect(a.linkTopics).toHaveBeenCalledWith("t1", "t3"));
    fireEvent.click(await screen.findByTitle("Unlink"));
    await waitFor(() => expect(a.unlinkTopics).toHaveBeenCalledWith("t1", "t2"));
  });

  it("creates, edits and deletes a subject", async () => {
    a.createSubject.mockResolvedValue({ success: true });
    a.updateSubject.mockResolvedValue({ success: true });
    a.deleteSubject.mockResolvedValue({ success: true });
    await renderLoaded();

    fireEvent.click(screen.getByRole("button", { name: /Add Subject/ }));
    expect(screen.getByText("Create New Subject")).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Enter subject title"), { target: { value: "Physics" } });
    fireEvent.click(screen.getByRole("button", { name: "Create Subject" }));
    await screen.findByText("Subject created successfully!");
    expect(field(a.createSubject.mock.calls[0][0], "title")).toBe("Physics");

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

  it("selects topics with checkboxes and opens the share modal with their ids", async () => {
    await renderLoaded();
    const boxes = screen.getAllByRole("checkbox");
    fireEvent.click(boxes[0]); // alphabetical: Loose C first
    fireEvent.click(screen.getByRole("button", { name: "Share 1 Topic" }));
    expect(screen.getByTestId("share-modal")).toHaveTextContent("t3");
  });

  it("selects all topics with Select All", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByTitle("Select All"));
    expect(screen.getByRole("button", { name: "Share 3 Topics" })).toBeInTheDocument();
  });

  it("applies a topicId deep link via getTopic", async () => {
    await renderLoaded({ selectedTopicId: "t2" });
    expect(await screen.findByRole("heading", { name: "Child B", level: 2 })).toBeInTheDocument();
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
    expect(await screen.findByRole("heading", { name: "Create New Topic" })).toBeInTheDocument();
    expect(onConsumed).toHaveBeenCalledTimes(1);
  });
});
