import { render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import TopicsWorkspace from "@/app/topics/TopicsWorkspace";
import * as actions from "@/app/actions";

const mockReplace = jest.fn();
const mockPush = jest.fn();
let mockSearch = "";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mockReplace, push: mockPush }),
  usePathname: () => "/topics",
  useSearchParams: () => new URLSearchParams(mockSearch),
}));
jest.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "T" } }, status: "authenticated" }),
}));
jest.mock("@/app/components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("@/app/components/RichTextEditor", () => ({ __esModule: true, default: () => null }));
jest.mock("@/app/components/ShareTopicsModal", () => ({ __esModule: true, default: () => null }));
let mockViewPage = true;
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    topics: {
      get viewPage() {
        return mockViewPage;
      },
    },
  },
}));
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
  { _id: "t1", title: "Root A", description: "<p>Alpha</p>", linkedTopics: [], subjectId: "s1" },
  { _id: "t2", title: "Child B", description: "<p>Beta</p>", linkedTopics: [], parentTopicId: "t1" },
  { _id: "t3", title: "Loose C", description: "", linkedTopics: [] },
];
const subjects = [{ _id: "s1", title: "Math", description: "", color: "#6366f1" }];

const pressed = (name: string) =>
  within(screen.getByRole("group", { name: "Topics mode" })).getByRole("button", { name }).getAttribute("aria-pressed");
const newTopicButton = () => screen.findByRole("button", { name: "New topic" });
const card = (name: string) => screen.getByRole("heading", { name, level: 3 }).closest("button") as HTMLElement;
const paneEdit = () =>
  within(screen.getByRole("region", { name: "Selected topic" })).getByRole("button", { name: "Edit" });

beforeEach(() => {
  jest.restoreAllMocks();
  jest.resetAllMocks();
  mockSearch = "";
  mockViewPage = true;
  window.localStorage.clear();
  Element.prototype.scrollIntoView = jest.fn();
  a.getTopics.mockResolvedValue(topics);
  a.getSubjects.mockResolvedValue(subjects);
  a.getTopic.mockImplementation(async (id: string) => topics.find((t) => t._id === id) ?? null);
});

describe("TopicsWorkspace mode resolution", () => {
  it("shows a two-option toggle with aria-pressed and defaults to Edit", async () => {
    render(<TopicsWorkspace />);
    expect(await newTopicButton()).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Topics mode" })).toBeInTheDocument();
    expect(pressed("Edit")).toBe("true");
    expect(pressed("Read-only")).toBe("false");
  });

  it("mode=edit opens Edit and mode=view opens Read-only without edit controls", async () => {
    mockSearch = "mode=edit";
    const { unmount } = render(<TopicsWorkspace />);
    expect(await newTopicButton()).toBeInTheDocument();
    unmount();

    mockSearch = "mode=view";
    render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    expect(pressed("Read-only")).toBe("true");
    expect(screen.queryByRole("button", { name: "New topic" })).toBeNull();
    expect(screen.queryByRole("button", { name: /add subject/i })).toBeNull();
  });

  it("ignores an invalid mode and falls back to the stored preference, then Edit", async () => {
    mockSearch = "mode=bogus";
    window.localStorage.setItem("denotes.topics.mode", "view");
    const { unmount } = render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    expect(pressed("Read-only")).toBe("true");
    unmount();

    window.localStorage.clear();
    render(<TopicsWorkspace />);
    expect(await newTopicButton()).toBeInTheDocument();
  });

  it("URL mode beats the stored preference", async () => {
    window.localStorage.setItem("denotes.topics.mode", "edit");
    mockSearch = "mode=view";
    render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    expect(pressed("Read-only")).toBe("true");
  });

  it("uses the stored preference when the URL has no mode", async () => {
    window.localStorage.setItem("denotes.topics.mode", "view");
    render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    expect(pressed("Read-only")).toBe("true");
  });

  it("mounts only one view and fetches once when the stored mode is view", async () => {
    window.localStorage.setItem("denotes.topics.mode", "view");
    render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    expect(a.getTopics).toHaveBeenCalledTimes(1);
    expect(a.getSubjects).toHaveBeenCalledTimes(1);
  });
});

describe("TopicsWorkspace layout", () => {
  it("renders one header (h1, toggle, search) with no hero, strip or max-w-7xl wrapper in Edit and Read", async () => {
    const check = (container: HTMLElement) => {
      expect(container.querySelector(".max-w-7xl")).toBeNull();
      expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Topics");
      const header = screen.getByRole("banner");
      expect(within(header).getByRole("group", { name: "Topics mode" })).toBeInTheDocument();
      expect(within(header).getByLabelText("Search topics")).toBeInTheDocument();
      expect(header.className).toContain("sticky");
      expect(screen.queryByText("Topic Manager")).toBeNull();
      expect(screen.queryByText("Knowledge Base")).toBeNull();
      expect(screen.queryByText(/Browse only/)).toBeNull();
    };
    const first = render(<TopicsWorkspace />);
    await newTopicButton();
    check(first.container);
    first.unmount();

    mockSearch = "mode=view";
    const second = render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    check(second.container);
  });

  it("the toggle shows 'Read' and 'Edit' while 'Read-only' stays the accessible name", async () => {
    render(<TopicsWorkspace />);
    await newTopicButton();
    const group = within(screen.getByRole("group", { name: "Topics mode" }));
    expect(group.getByRole("button", { name: "Read-only" })).toHaveTextContent(/^Read$/);
    expect(group.getByRole("button", { name: "Edit" })).toHaveTextContent(/^Edit$/);
  });

  it("does not leave the loading placeholder behind once the mode is resolved", async () => {
    render(<TopicsWorkspace />);
    await newTopicButton();
    expect(screen.queryByTestId("topics-mode-loading")).toBeNull();
  });
});

describe("TopicsWorkspace toggle", () => {
  it("replaces the URL (not push), keeps other params, and stores the choice", async () => {
    mockSearch = "foo=bar";
    render(<TopicsWorkspace />);
    await newTopicButton();
    fireEvent.click(screen.getByRole("button", { name: "Read-only" }));
    expect(mockReplace).toHaveBeenCalledWith("/topics?foo=bar&mode=view", { scroll: false });
    expect(mockPush).not.toHaveBeenCalled();
    expect(window.localStorage.getItem("denotes.topics.mode")).toBe("view");
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    expect(pressed("Read-only")).toBe("true");
  });

  it("does not crash when localStorage throws", async () => {
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    render(<TopicsWorkspace />);
    await newTopicButton();
    fireEvent.click(screen.getByRole("button", { name: "Read-only" }));
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    expect(mockReplace).toHaveBeenCalled();
  });

  it("keeps the search text across a toggle", async () => {
    render(<TopicsWorkspace />);
    await newTopicButton();
    fireEvent.change(screen.getByLabelText("Search topics"), { target: { value: "Loose" } });
    fireEvent.click(screen.getByRole("button", { name: "Read-only" }));
    await screen.findByRole("heading", { name: "Loose C", level: 3 });
    expect(screen.getByLabelText("Search topics")).toHaveValue("Loose");
    expect(screen.queryByRole("heading", { name: "Root A", level: 3 })).toBeNull();
  });

  it("keeps the active subject tab across a toggle", async () => {
    render(<TopicsWorkspace />);
    fireEvent.click(await screen.findByRole("button", { name: /Math/ }));
    fireEvent.click(screen.getByRole("button", { name: "Read-only" }));
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    expect(screen.getByRole("heading", { name: "Child B", level: 3 })).toBeInTheDocument(); // inherited
    expect(screen.queryByRole("heading", { name: "Loose C", level: 3 })).toBeNull();
  });

  it("keeps the selected topic across a toggle", async () => {
    mockSearch = "mode=view";
    render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "Loose C", level: 3 });
    fireEvent.click(card("Loose C"));
    fireEvent.click(paneEdit());
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Loose C"));
  });
});

describe("TopicsWorkspace Edit action and deep links", () => {
  it("the Read-only card Edit action replaces the URL with mode=edit&topicId and shows Edit mode", async () => {
    mockSearch = "mode=view";
    render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    fireEvent.click(card("Root A"));
    fireEvent.click(paneEdit());
    expect(mockReplace).toHaveBeenCalledWith("/topics?mode=edit&topicId=t1", { scroll: false });
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Root A"));
    expect(pressed("Edit")).toBe("true");
  });

  it("topicId deep link selects the topic in Edit mode", async () => {
    mockSearch = "topicId=t2";
    render(<TopicsWorkspace />);
    await waitFor(() => expect(screen.getByLabelText("Title")).toHaveValue("Child B"));
  });

  it("topicId deep link selects and scrolls in Read-only mode", async () => {
    mockSearch = "mode=view&topicId=t2";
    render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "Child B", level: 3 });
    await waitFor(() => expect(Element.prototype.scrollIntoView).toHaveBeenCalled());
    expect(screen.getByRole("region", { name: "Selected topic" })).toBeInTheDocument();
  });

  it("an unknown topicId is ignored without error in both modes", async () => {
    mockSearch = "topicId=nope";
    const { unmount } = render(<TopicsWorkspace />);
    expect(await screen.findByText("Select a Topic")).toBeInTheDocument();
    unmount();
    mockSearch = "mode=view&topicId=nope";
    render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    expect(Element.prototype.scrollIntoView).not.toHaveBeenCalled();
  });

  it("action=new opens Edit mode with the create form, even if view is stored", async () => {
    window.localStorage.setItem("denotes.topics.mode", "view");
    mockSearch = "action=new";
    render(<TopicsWorkspace />);
    expect(await screen.findByRole("heading", { name: "New topic" })).toBeInTheDocument();
    expect(pressed("Edit")).toBe("true");
  });

  it("action=new opens the form only once (not again after toggling away and back)", async () => {
    mockSearch = "action=new";
    render(<TopicsWorkspace />);
    await screen.findByRole("heading", { name: "New topic" });
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    fireEvent.click(screen.getByRole("button", { name: "Read-only" }));
    await screen.findByRole("heading", { name: "Root A", level: 3 });
    fireEvent.click(within(screen.getByRole("group", { name: "Topics mode" })).getByRole("button", { name: "Edit" }));
    await newTopicButton();
    expect(screen.queryByRole("heading", { name: "New topic" })).toBeNull();
  });
});

describe("TopicsWorkspace with the viewPage flag off", () => {
  it("renders Edit only: no toggle and mode=view is ignored", async () => {
    mockViewPage = false;
    mockSearch = "mode=view";
    window.localStorage.setItem("denotes.topics.mode", "view");
    render(<TopicsWorkspace />);
    expect(await newTopicButton()).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Topics mode" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Read-only" })).toBeNull();
  });
});
