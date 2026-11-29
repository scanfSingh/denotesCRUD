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
  getSharedTopics: jest.fn(),
  getSharedTopicsByMe: jest.fn(),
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
      { _id: "x1", title: "Shared One", description: "<p>Secret one</p>", linkedTopics: [] },
      { _id: "x2", title: "Shared Two", description: "<p>Two</p>", linkedTopics: [] },
    ],
  },
];

const onSelected = jest.fn();

function Harness({ selectedTopicId = null, sharedEnabled = true }: { selectedTopicId?: string | null; sharedEnabled?: boolean }) {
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
      sharedEnabled={sharedEnabled}
    />
  );
}

async function renderLoaded(props: Parameters<typeof Harness>[0] = {}) {
  render(<Harness {...props} />);
  await screen.findByRole("button", { name: "New topic" });
  await waitFor(() => expect(screen.queryByText("Loading...")).toBeNull());
}

const nav = () => within(screen.getByRole("complementary", { name: "Topic navigator" }));
const select = () => nav().getByLabelText("Subject");
const options = () => within(select()).getAllByRole("option").map((o) => o.textContent);
const goShared = async () => {
  await waitFor(() => expect(options().some((o) => /^Shared with me/.test(o ?? ""))).toBe(true));
  fireEvent.change(select(), { target: { value: "shared" } });
};
const openShared = async (name = /Shared One/) => {
  await goShared();
  fireEvent.click(await screen.findByRole("button", { name }));
  await screen.findByTestId("shared-notice");
};

beforeEach(() => {
  jest.resetAllMocks();
  a.getTopics.mockResolvedValue(topics);
  a.getSubjects.mockResolvedValue(subjects);
  a.getTopic.mockImplementation(async (id: string) => topics.find((t) => t._id === id) ?? null);
  a.getSharedTopics.mockResolvedValue(shares);
  a.getSharedTopicsByMe.mockResolvedValue([]);
  window.confirm = jest.fn(() => true);
  window.localStorage.clear();
  // @ts-expect-error jsdom has no matchMedia: the hook defaults to desktop
  delete window.matchMedia;
});

describe("TopicsEditView shared source", () => {
  it("keeps own counts and stats free of shared topics", async () => {
    await renderLoaded();
    await waitFor(() => expect(options()).toContain("Shared with me (2)"));
    expect(options()).toEqual(["All topics (2)", "Math (1)", "Unassigned (1)", "Shared with me (2)"]);
    expect(screen.getByText("1 subject · 2 topics · 2 root · 0 linked")).toBeInTheDocument();
    expect(within(screen.getByRole("tree")).queryByText("Shared One")).toBeNull();
  });

  it("omits the option when disabled", async () => {
    await renderLoaded({ sharedEnabled: false });
    expect(options().some((o) => /shared/i.test(o ?? ""))).toBe(false);
    expect(a.getSharedTopics).not.toHaveBeenCalled();
  });

  it("opens a shared topic read-only: no form fields, Save, Delete, Add sub-topic, Link, Share or checkboxes", async () => {
    await renderLoaded();
    await openShared();
    expect(screen.getByTestId("shared-notice")).toHaveTextContent("Shared by Ann");
    expect(screen.getByText("Secret one")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
    expect(screen.queryByTestId("rte")).toBeNull();
    expect(screen.queryByLabelText("Title")).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    for (const name of [/save/i, /delete/i, /add sub-topic/i, /^link/i, /^share\b/i, /^info$/i, /^edit$/i]) {
      expect(screen.queryByRole("button", { name })).toBeNull();
    }
    expect(screen.queryByRole("complementary", { name: "Topic info" })).toBeNull();
    ["createTopic", "updateTopic", "deleteTopic", "linkTopics", "unlinkTopics"].forEach((n) => expect(a[n]).not.toHaveBeenCalled());
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith("x1"));
  });

  it("hides Select all and the tree heading in the Shared source and never feeds shared ids to the share modal", async () => {
    await renderLoaded();
    // select an own topic first so the Share button appears
    fireEvent.click(within(screen.getByRole("tree")).getAllByRole("checkbox")[0]);
    expect(screen.getByRole("button", { name: /^Share 1 Topic/ })).toBeInTheDocument();
    await goShared();
    await screen.findByTestId("shared-list");
    expect(screen.queryByRole("button", { name: /select all|deselect all/i })).toBeNull();
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.queryByRole("button", { name: /^Share \d/ })).toBeNull();
    fireEvent.change(select(), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /^Share 1 Topic/ }));
    const ids = screen.getByTestId("share-modal").textContent ?? "";
    expect(ids).not.toMatch(/x1|x2/);
    expect(["t1", "t3"]).toContain(ids);
  });

  it("New topic from the Shared source leaves it and opens an own create form without a bogus subject", async () => {
    await renderLoaded();
    await openShared();
    fireEvent.click(screen.getByRole("button", { name: "New topic" }));
    expect(await screen.findByRole("heading", { name: "New topic" })).toBeInTheDocument();
    expect(select()).toHaveValue("");
    expect(screen.queryByTestId("shared-notice")).toBeNull();
  });

  it("deep link: own id opens the editor; shared id opens the read-only reader; unknown shows nothing", async () => {
    const own = render(<Harness selectedTopicId="t1" />);
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    own.unmount();

    onSelected.mockClear();
    a.getTopic.mockClear();
    render(<Harness selectedTopicId="x2" />);
    expect(await screen.findByTestId("shared-notice")).toHaveTextContent("Shared by Ann");
    expect(screen.queryByLabelText("Title")).toBeNull();
    expect(select()).toHaveValue("shared");
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith("x2"));
    // getTopic is userId-scoped: a shared id never resolves through it
    expect(a.getTopic).toHaveBeenCalledWith("x2");
    expect(await a.getTopic.mock.results[0].value).toBeNull();
  });

  it("deep link: an id that is neither own nor shared is ignored", async () => {
    await renderLoaded({ selectedTopicId: "forged" });
    await waitFor(() => expect(onSelected).toHaveBeenLastCalledWith(null));
    expect(screen.queryByTestId("shared-notice")).toBeNull();
    expect(screen.getByText("Select a Topic")).toBeInTheDocument();
  });

  it("a rejected shared load does not break own topics; Retry reloads", async () => {
    a.getSharedTopics.mockRejectedValueOnce(new Error("down"));
    await renderLoaded();
    expect(within(screen.getByRole("tree")).getByText("Root A")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.change(select(), { target: { value: "shared" } });
    expect(await screen.findByRole("alert")).toHaveTextContent(/could not load shared topics/i);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(await screen.findByTestId("shared-list")).toBeInTheDocument();
    expect(a.getSharedTopics).toHaveBeenCalledTimes(2);
  });

  it("shows loading and empty states for the Shared source", async () => {
    let resolve: (v: unknown) => void = () => {};
    a.getSharedTopics.mockReturnValue(new Promise((r) => (resolve = r)));
    await renderLoaded();
    fireEvent.change(select(), { target: { value: "shared" } });
    expect(screen.getByText(/loading shared topics/i)).toBeInTheDocument();
    resolve([]);
    const links = await screen.findAllByRole("link", { name: /friends/i });
    links.forEach((l) => expect(l).toHaveAttribute("href", "/friends"));
  });

  it("Info drawer shows who an own topic is shared with, and nothing when the load rejects", async () => {
    a.getSharedTopicsByMe.mockResolvedValue([
      { _id: "m1", sharedBy: "me", sharedWith: ["u5", "u6"], sharedWithNames: { u5: "Bob", u6: "Cy" }, topicIds: ["t1"] },
    ]);
    const first = render(<Harness selectedTopicId="t1" />);
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.click(screen.getByRole("button", { name: "Info" }));
    expect(await screen.findByText("Shared with Bob, Cy")).toBeInTheDocument();
    first.unmount();

    a.getSharedTopicsByMe.mockRejectedValue(new Error("x"));
    render(<Harness selectedTopicId="t1" />);
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    fireEvent.click(screen.getByRole("button", { name: "Info" }));
    expect(screen.queryByText(/^Shared with (Bob|Cy)/)).toBeNull();
    expect(screen.getByRole("complementary", { name: "Topic info" })).toBeInTheDocument();
  });
});
