import { useState } from "react";
import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import TopicsReadView from "@/app/topics/TopicsReadView";
import * as actions from "@/app/actions";

jest.mock("@/app/actions", () => ({
  getTopics: jest.fn(),
  getSubjects: jest.fn(),
  getTopic: jest.fn(),
  getSharedTopics: jest.fn(),
}));

const a = actions as unknown as Record<string, jest.Mock>;

const topics = [
  { _id: "t1", title: "Root A", description: "<p>Alpha</p>", linkedTopics: [], subjectId: "s1" },
  { _id: "t3", title: "Loose C", description: "", linkedTopics: [] },
];
const subjects = [{ _id: "s1", title: "Math", description: "", color: "#6366f1" }];
const shares = [
  {
    _id: "sh1",
    sharedBy: "u1",
    sharedByName: "Ann",
    sharedWith: ["me"],
    topicIds: ["x1", "x2"],
    createdAt: new Date("2024-03-05T12:00:00Z"),
    topics: [
      { _id: "x1", title: "Shared One", description: "<p>Secret one</p>", linkedTopics: ["x2"] },
      { _id: "x2", title: "Shared Two", description: "<p>Two</p>", linkedTopics: [] },
    ],
  },
  {
    _id: "sh2",
    sharedBy: "u2",
    sharedByName: "Bob",
    sharedWith: ["me"],
    topicIds: ["x3"],
    createdAt: new Date("2024-02-01T12:00:00Z"),
    topics: [{ _id: "x3", title: "Shared Three", description: "", linkedTopics: [] }],
  },
];

const onSelected = jest.fn();
const onRequestEdit = jest.fn();

function Harness({
  selectedTopicId = null,
  initialFilter = null,
  sharedEnabled = true,
}: {
  selectedTopicId?: string | null;
  initialFilter?: string | null;
  sharedEnabled?: boolean;
}) {
  const [q, setQ] = useState("");
  const [f, setF] = useState<string | null>(initialFilter);
  return (
    <TopicsReadView
      searchQuery={q}
      onSearchQueryChange={setQ}
      activeSubjectFilter={f}
      onActiveSubjectFilterChange={setF}
      selectedTopicId={selectedTopicId}
      onSelectedTopicIdChange={onSelected}
      onRequestEdit={onRequestEdit}
      sharedEnabled={sharedEnabled}
    />
  );
}

const select = () => screen.getByLabelText("Subject");
const options = () => within(select()).getAllByRole("option").map((o) => o.textContent);
const ownRows = () => Array.from(document.querySelectorAll("button[data-topic-id]")).map((b) => b.getAttribute("data-topic-id"));
const goShared = () => fireEvent.change(select(), { target: { value: "shared" } });

beforeEach(() => {
  jest.resetAllMocks();
  a.getTopics.mockResolvedValue(topics);
  a.getSubjects.mockResolvedValue(subjects);
  a.getTopic.mockResolvedValue(null);
  a.getSharedTopics.mockResolvedValue(shares);
  Element.prototype.scrollIntoView = jest.fn();
  // @ts-expect-error jsdom has no matchMedia: the hook defaults to desktop
  delete window.matchMedia;
});

describe("TopicsReadView shared source", () => {
  it("adds Shared with me (n) while own counts and stats exclude shared topics", async () => {
    render(<Harness />);
    await waitFor(() => expect(ownRows()).toHaveLength(2));
    await waitFor(() => expect(options()).toContain("Shared with me (3)"));
    expect(options()).toEqual(["All topics (2)", "Math (1)", "Unassigned (1)", "Shared with me (3)"]);
    expect(screen.getByText("1 subject · 2 topics · 2 root · 0 linked")).toBeInTheDocument();
    expect(screen.queryByText("Shared One")).toBeNull();
  });

  it("omits the option and never calls getSharedTopics when disabled", async () => {
    render(<Harness sharedEnabled={false} />);
    await waitFor(() => expect(ownRows()).toHaveLength(2));
    expect(options().some((o) => /shared/i.test(o ?? ""))).toBe(false);
    expect(a.getSharedTopics).not.toHaveBeenCalled();
  });

  it("lists shared topics grouped by sharer with name and date", async () => {
    render(<Harness />);
    await waitFor(() => expect(options()).toContain("Shared with me (3)"));
    goShared();
    const list = await screen.findByTestId("shared-list");
    expect(within(list).getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["AAnn", "BBob"]);
    const row = within(list).getByRole("button", { name: /Shared One/ });
    expect(row).toHaveTextContent("Shared by Ann");
    expect(row).toHaveTextContent(new Date("2024-03-05T12:00:00Z").toLocaleDateString());
    expect(screen.getByText("3 shared by 2 people")).toBeInTheDocument();
    expect(ownRows()).not.toContain("t1");
  });

  it("opens a shared topic read-only with an announced notice and no Edit button", async () => {
    render(<Harness />);
    await waitFor(() => expect(options()).toContain("Shared with me (3)"));
    goShared();
    fireEvent.click(await screen.findByRole("button", { name: /Shared One/ }));
    const notice = await screen.findByTestId("shared-notice");
    expect(notice).toHaveAttribute("role", "status");
    expect(notice).toHaveTextContent("Shared by Ann");
    expect(notice).toHaveTextContent("read-only");
    expect(screen.getByText("Secret one")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /edit/i })).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(onRequestEdit).not.toHaveBeenCalled();
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith("x1"));
  });

  it("Previous/Next move within the shared list and search filters it", async () => {
    render(<Harness initialFilter="shared" />);
    fireEvent.click(await screen.findByRole("button", { name: /Shared One/ }));
    fireEvent.click(screen.getByRole("button", { name: "Next topic" }));
    expect(await screen.findByRole("heading", { name: "Shared Two", level: 2 })).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Search topics"), { target: { value: "three" } });
    expect(within(screen.getByTestId("shared-list")).getAllByRole("button")).toHaveLength(1);
    fireEvent.change(screen.getByLabelText("Search topics"), { target: { value: "zzz" } });
    expect(screen.getByText("No topics match your search.")).toBeInTheDocument();
  });

  it("switching back to an own source drops the shared selection", async () => {
    render(<Harness initialFilter="shared" />);
    fireEvent.click(await screen.findByRole("button", { name: /Shared One/ }));
    await screen.findByTestId("shared-notice");
    fireEvent.change(select(), { target: { value: "" } });
    await waitFor(() => expect(ownRows()).toEqual(expect.arrayContaining(["t1", "t3"])));
    expect(screen.queryByTestId("shared-notice")).toBeNull();
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith(null));
  });

  it("deep link: an own topic id wins, and the shared list is not consulted for it", async () => {
    render(<Harness selectedTopicId="t1" />);
    expect(await screen.findByRole("region", { name: "Selected topic" })).toHaveTextContent("Root A");
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith("t1"));
    expect(screen.queryByTestId("shared-notice")).toBeNull();
  });

  it("deep link: a shared topic id opens the Shared source and the read-only reader", async () => {
    render(<Harness selectedTopicId="x2" />);
    expect(await screen.findByTestId("shared-notice")).toHaveTextContent("Shared by Ann");
    expect(select()).toHaveValue("shared");
    expect(screen.getByRole("heading", { name: "Shared Two", level: 2 })).toBeInTheDocument();
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith("x2"));
    expect(a.getTopic).not.toHaveBeenCalled();
  });

  it("deep link: an id that is neither own nor shared shows nothing", async () => {
    render(<Harness selectedTopicId="forged" />);
    await waitFor(() => expect(ownRows()).toHaveLength(2));
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith(null));
    expect(screen.queryByTestId("shared-notice")).toBeNull();
    expect(screen.queryByRole("heading", { name: "forged" })).toBeNull();
    expect(select()).toHaveValue("");
  });

  it("a shared id is ignored when the shared source is disabled", async () => {
    render(<Harness selectedTopicId="x2" sharedEnabled={false} />);
    await waitFor(() => expect(ownRows()).toHaveLength(2));
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith(null));
    expect(screen.queryByTestId("shared-notice")).toBeNull();
  });

  it("isolates a rejected shared load: own topics render, Retry reloads", async () => {
    a.getSharedTopics.mockRejectedValueOnce(new Error("boom"));
    render(<Harness />);
    await waitFor(() => expect(ownRows()).toHaveLength(2));
    expect(screen.queryByRole("alert")).toBeNull(); // error is inside the Shared source only
    goShared();
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load shared topics/i);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByTestId("shared-list")).toBeInTheDocument();
    expect(a.getSharedTopics).toHaveBeenCalledTimes(2);
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows a loading state for the shared source while own topics are already rendered", async () => {
    let resolve: (v: unknown) => void = () => {};
    a.getSharedTopics.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<Harness />);
    await waitFor(() => expect(ownRows()).toHaveLength(2));
    goShared();
    expect(screen.getByText(/loading shared topics/i)).toBeInTheDocument();
    resolve(shares);
    expect(await screen.findByTestId("shared-list")).toBeInTheDocument();
    expect(screen.queryByText(/loading shared topics/i)).toBeNull();
  });

  it("shows an empty state with a link to /friends when nothing is shared", async () => {
    a.getSharedTopics.mockResolvedValue([]);
    render(<Harness />);
    await waitFor(() => expect(options()).toContain("Shared with me (0)"));
    goShared();
    const links = await screen.findAllByRole("link", { name: /friends/i });
    expect(links.length).toBeGreaterThan(0);
    links.forEach((l) => expect(l).toHaveAttribute("href", "/friends"));
  });
});
