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
  { _id: "t1", title: "Root A", description: "<p>Alpha</p>", linkedTopics: ["t2"], subjectId: "s1", createdAt: new Date("2024-01-02") },
  { _id: "t2", title: "Child B", description: "<p>Beta</p>", linkedTopics: ["t1"], parentTopicId: "t1" },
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

beforeEach(() => {
  jest.resetAllMocks();
  a.getTopics.mockResolvedValue(topics);
  a.getSubjects.mockResolvedValue(subjects);
  a.getTopic.mockResolvedValue(null);
  window.scrollTo = jest.fn();
});

async function renderLoaded(selectedTopicId: string | null = null) {
  render(<Harness selectedTopicId={selectedTopicId} />);
  await screen.findByRole("heading", { name: "Root A", level: 3 });
}

describe("TopicsReadView", () => {
  it("shows no create/edit/delete/link/share controls and calls no mutations", async () => {
    await renderLoaded();
    const names = screen.getAllByRole("button").map((b) => (b.textContent || "") + (b.getAttribute("title") || ""));
    names.forEach((n) => expect(n).not.toMatch(/new topic|add topic|add subject|delete|unlink|link to|share|^edit$/i));
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByText("Create New Topic")).toBeNull();
    ["createTopic", "updateTopic", "deleteTopic", "linkTopics", "unlinkTopics", "createSubject", "updateSubject", "deleteSubject"].forEach(
      (n) => expect(a[n]).not.toHaveBeenCalled()
    );
  });

  it("shows stats", async () => {
    await renderLoaded();
    expect(screen.getByText("Total Topics").parentElement).toHaveTextContent("3");
    expect(screen.getByText("Root Topics").parentElement).toHaveTextContent("2");
    expect(screen.getByText("With Links").parentElement).toHaveTextContent("2");
  });

  it("filters by search, shows the results count, clears, and shows the empty state", async () => {
    await renderLoaded();
    const input = screen.getByPlaceholderText("Search topics...");
    fireEvent.change(input, { target: { value: "Loose" } });
    expect(headings()).toEqual(["Loose C"]);
    expect(screen.getByText("Showing 1 of 3 topics")).toBeInTheDocument();
    fireEvent.click(screen.getByText("✕"));
    expect(headings()).toHaveLength(3);
    fireEvent.change(input, { target: { value: "zzz" } });
    expect(screen.getByText("No topics match your search.")).toBeInTheDocument();
    fireEvent.click(screen.getByText("Clear search"));
    expect(headings()).toHaveLength(3);
  });

  it("filters by subject tab using the inherited subject, and by Unassigned", async () => {
    await renderLoaded();
    const mathTab = screen.getByRole("button", { name: /Math/ });
    expect(mathTab).toHaveTextContent("2"); // t1 direct + t2 inherited
    fireEvent.click(mathTab);
    expect(headings().sort()).toEqual(["Child B", "Root A"]);
    const unassigned = screen.getByRole("button", { name: /Unassigned/ });
    expect(unassigned).toHaveTextContent("1");
    fireEvent.click(unassigned);
    expect(headings()).toEqual(["Loose C"]);
    fireEvent.click(screen.getByRole("button", { name: /^All/ }));
    expect(headings()).toHaveLength(3);
  });

  it("toggles grid and list layouts", async () => {
    await renderLoaded();
    const container = () => screen.getByRole("heading", { name: "Root A", level: 3 }).closest("div.group")!.parentElement!;
    expect(container().className).toContain("grid");
    fireEvent.click(screen.getByTitle("List view"));
    expect(container().className).toContain("space-y-4");
    fireEvent.click(screen.getByTitle("Grid view"));
    expect(container().className).toContain("grid");
  });

  it("collapses and expands the tree", async () => {
    await renderLoaded();
    expect(screen.getAllByText("Child B")).toHaveLength(2); // card + tree node
    fireEvent.click(screen.getByText("Collapse All"));
    expect(screen.getAllByText("Child B")).toHaveLength(1);
    fireEvent.click(screen.getByText("Expand All"));
    expect(screen.getAllByText("Child B")).toHaveLength(2);
  });

  it("expands a card to show linked chips; a chip scrolls to and highlights the target", async () => {
    await renderLoaded();
    expect(screen.queryByText("Linked Topics")).toBeNull();
    fireEvent.click(screen.getByRole("heading", { name: "Root A", level: 3 }));
    expect(screen.getByText("Linked Topics")).toBeInTheDocument();
    const chip = screen.getByRole("button", { name: "Child B" });
    fireEvent.click(chip);
    expect(window.scrollTo).toHaveBeenCalled();
    const childCard = screen.getByRole("heading", { name: "Child B", level: 3 }).closest("div.group")!;
    expect(childCard.className).toContain("ring-4");
  });

  it("shows the parent breadcrumb, subject badge and footer date", async () => {
    await renderLoaded();
    const childCard = screen.getByRole("heading", { name: "Child B", level: 3 }).closest("div.group") as HTMLElement;
    expect(within(childCard).getByTitle("Root A")).toBeInTheDocument(); // breadcrumb
    expect(within(childCard).getByText("Math")).toBeInTheDocument(); // inherited badge
    const rootCard = screen.getByRole("heading", { name: "Root A", level: 3 }).closest("div.group") as HTMLElement;
    expect(rootCard).toHaveTextContent(new Date("2024-01-02").toLocaleDateString());
  });

  it("shows the empty state when there are no topics", async () => {
    a.getTopics.mockResolvedValue([]);
    render(<Harness />);
    expect(await screen.findByText("No topics yet")).toBeInTheDocument();
  });

  it("offers an Edit action on an expanded card that requests edit mode", async () => {
    await renderLoaded();
    fireEvent.click(screen.getByRole("heading", { name: "Root A", level: 3 }));
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(onRequestEdit).toHaveBeenCalledWith("t1");
  });

  it("applies a topicId deep link: expands the card and scrolls to it", async () => {
    await renderLoaded("t2");
    await waitFor(() => expect(window.scrollTo).toHaveBeenCalled());
    expect(screen.getByRole("button", { name: "Edit" })).toBeInTheDocument();
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith("t2"));
  });

  it("ignores an unknown topicId without error", async () => {
    await renderLoaded("nope");
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith(null));
    expect(window.scrollTo).not.toHaveBeenCalled();
    expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
  });
});
