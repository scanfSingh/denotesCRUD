import { render, screen, waitFor, within } from "@testing-library/react";
import Home from "@/app/page";
import { getSharedTopics, getSubjects, getTasks, getTopics } from "@/app/actions";
import { getMyInterviewProgress } from "@/app/interview-progress-actions";
import { getMyLearningPlan } from "@/app/interview-learning-plan-actions";

let mockStatus: "authenticated" | "unauthenticated" = "unauthenticated";

jest.mock("next-auth/react", () => ({
  useSession: () => ({
    data: mockStatus === "authenticated" ? { user: { name: "Test User" } } : null,
    status: mockStatus,
  }),
}));
jest.mock("@/app/actions", () => ({
  testDatabaseConnection: jest.fn().mockResolvedValue(true),
  getSharedTopics: jest.fn(),
  getTopics: jest.fn(),
  getSubjects: jest.fn(),
  getTasks: jest.fn(),
  toggleTask: jest.fn(),
}));
jest.mock("@/app/interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn() }));
jest.mock("@/app/interview-learning-plan-actions", () => ({ getMyLearningPlan: jest.fn() }));
let mockInterviewFlags: Record<string, boolean> = { enabled: false };
let mockFlags: Record<string, Record<string, boolean>>;
jest.mock("@/app/components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({ ...mockFlags, interview: mockInterviewFlags }),
}));
jest.mock("@/app/components/Navigation", () => ({ __esModule: true, default: () => null }));

const mockGetShared = getSharedTopics as jest.Mock;
const mockGetTopics = getTopics as jest.Mock;
const mockGetSubjects = getSubjects as jest.Mock;
const mockGetTasks = getTasks as jest.Mock;
const mockProgress = getMyInterviewProgress as jest.Mock;

const sharedFixture = [
  {
    _id: "s1",
    sharedBy: "u2",
    sharedByName: "Friend One",
    createdAt: new Date(),
    topics: [{ _id: "t1", title: "Topic Title", description: "<p>Hello</p>" }],
  },
  {
    _id: "s2",
    sharedBy: "u3",
    sharedByName: "Friend Two",
    createdAt: new Date(Date.now() - 86_400_000),
    topics: [{ _id: "t2", title: "Other Topic", description: "<p>World</p>" }],
  },
];
const topicsFixture = [
  { _id: "a", title: "Caching strategies", description: "", linkedTopics: [], subjectId: "s1", updatedAt: new Date() },
  { _id: "b", title: "Sliding window", description: "", linkedTopics: [], updatedAt: new Date(Date.now() - 3_600_000) },
];
const subjectsFixture = [{ _id: "s1", title: "System Design", description: "", color: "#818CF8" }];
const tasksFixture = [
  { _id: "k1", title: "Revise hashing", description: "", completed: false },
  { _id: "k2", title: "Write story", description: "", completed: false },
  { _id: "k3", title: "Old task", description: "", completed: true },
];
const progressFixture = {
  trend: [{ score: 6 }, { score: 8 }],
  topics: [],
  suggestions: [],
  hasAnswerData: true,
};
const allFlagsOn = () => ({
  ragChat: { enabled: true },
  topics: { enabled: true, viewPage: true },
  notes: { tasks: true },
  audioNotes: { enabled: true },
  social: { sharedTopics: true },
});

beforeEach(() => {
  mockStatus = "unauthenticated";
  mockFlags = allFlagsOn();
  mockGetShared.mockReset().mockResolvedValue([]);
  mockGetTopics.mockReset().mockResolvedValue(topicsFixture);
  mockGetSubjects.mockReset().mockResolvedValue(subjectsFixture);
  mockGetTasks.mockReset().mockResolvedValue(tasksFixture);
  mockInterviewFlags = { enabled: false };
  mockProgress.mockReset().mockResolvedValue({ trend: [], topics: [], suggestions: [], hasAnswerData: false });
  (getMyLearningPlan as jest.Mock).mockReset().mockResolvedValue({ plan: null, completedSessionCount: 0, stale: false });
});

describe("Home page (guest)", () => {
  it("shows the mark in the hero and in the footer brand", async () => {
    const { container } = render(<Home />);
    await waitFor(() => expect(screen.getByText("Connected")).toBeInTheDocument());
    const hero = screen.getByRole("img", { name: "denotes" });
    expect(hero).toHaveAttribute("width", "72");
    const footerSvg = container.querySelector("footer svg");
    expect(footerSvg).not.toBeNull();
    expect(footerSvg).toHaveAttribute("aria-hidden", "true");
  });

  it("renders no blog section or link", async () => {
    render(<Home />);
    await waitFor(() => expect(screen.getByText("Connected")).toBeInTheDocument());
    expect(screen.queryByText(/latest posts/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /blog/i })).toBeNull();
  });

  it("shows no interview progress widget and calls no progress actions", async () => {
    mockInterviewFlags = { enabled: true, homeProgress: true, progressTracking: true, learningPlan: true };
    render(<Home />);
    await waitFor(() => expect(screen.getByText("Connected")).toBeInTheDocument());
    expect(screen.queryByText("Interview progress")).toBeNull();
    expect(getMyInterviewProgress).not.toHaveBeenCalled();
    expect(getMyLearningPlan).not.toHaveBeenCalled();
  });

  it("gives feature icons different accent colours", () => {
    const { container } = render(<Home />);
    const classes = Array.from(container.querySelectorAll("div.w-12.h-12")).map(
      (el) => (el.className.match(/text-[a-z]+-\d+/) || [""])[0]
    );
    expect(classes.length).toBeGreaterThan(1);
    expect(new Set(classes).size).toBeGreaterThan(1);
  });

  it("has no assistant content even with ragChat.enabled on, and keeps the other sections", async () => {
    const { container } = render(<Home />);
    await waitFor(() => expect(screen.getByText("Connected")).toBeInTheDocument());
    expect(screen.queryByText(/new: ai assistant/i)).toBeNull();
    expect(screen.queryByText(/ai assistant/i)).toBeNull();
    expect(screen.queryByText(/chat with an ai/i)).toBeNull();
    expect(screen.queryByText(/denotes assistant/i)).toBeNull();
    expect(screen.getByText(/build your personal knowledge base/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /one workspace for notes/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /ready to bring your notes together/i })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Task Management" })).toBeInTheDocument();
    expect(container.querySelector("footer")).not.toBeNull();
  });

  it("shows a closing Get started CTA linking to /login", () => {
    render(<Home />);
    const links = screen.getAllByRole("link", { name: /get started/i });
    expect(links.length).toBeGreaterThanOrEqual(2);
    links.forEach((l) => expect(l).toHaveAttribute("href", "/login"));
  });
});

describe("Home page (signed in)", () => {
  beforeEach(() => {
    mockStatus = "authenticated";
  });

  const open = async () => {
    const utils = render(<Home />);
    await screen.findByText("Caching strategies");
    return utils;
  };

  it("renders no assistant UI even when ragChat.enabled is on", async () => {
    mockGetShared.mockResolvedValue(sharedFixture);
    await open();
    expect(screen.queryByText(/assistant/i)).toBeNull();
    expect(screen.queryByText(/ask ai/i)).toBeNull();
    expect(screen.queryByRole("button", { name: /chat|assistant|ask/i })).toBeNull();
    expect(screen.queryByPlaceholderText(/ask/i)).toBeNull();
  });

  it("greets the user with an h1 and offers the quick-create links", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^(Still up|Good (morning|afternoon|evening)), Test$/);
    const nav = screen.getByRole("navigation", { name: "Quick create" });
    expect(within(nav).getAllByRole("link")).toHaveLength(3); // interview flag is off
  });

  it("shows the four tiles with values from the data sources", async () => {
    mockGetShared.mockResolvedValue(sharedFixture);
    mockInterviewFlags = { enabled: true, homeProgress: false, progressTracking: true, learningPlan: true };
    mockProgress.mockResolvedValue(progressFixture);
    const { container } = await open();
    expect(await screen.findByRole("link", { name: "Topics: 2, 1 subject" })).toHaveAttribute("href", "/topics");
    expect(screen.getByRole("link", { name: "Open tasks: 2, 1 done" })).toHaveAttribute("href", "/crud");
    expect(screen.getByRole("link", { name: "Shared with you: 2, from 2 people" })).toHaveAttribute("href", "/shared-topics");
    expect(screen.getByRole("link", { name: "Interview average: 7.0 / 10, 2 interviews" })).toHaveAttribute(
      "href",
      "/mock-interview?tab=progress"
    );
    expect(container.querySelector('a[href="/topics-view"]')).toBeNull();
  });

  it("composes the sections as labelled regions", async () => {
    mockInterviewFlags = { enabled: true, homeProgress: true, progressTracking: true, learningPlan: true };
    mockProgress.mockResolvedValue(progressFixture);
    await open();
    for (const name of ["Continue where you left off", "Shared with you", "Open tasks", "Interview progress"]) {
      expect(screen.getByRole("region", { name })).toBeInTheDocument();
    }
    expect(screen.getByRole("checkbox", { name: "Revise hashing" })).toBeInTheDocument();
  });

  it("no longer renders the old quick actions, overview or contributors columns", async () => {
    mockGetShared.mockResolvedValue(sharedFixture);
    const { container } = await open();
    expect(screen.queryByText(/quick actions/i)).toBeNull();
    expect(screen.queryByText("Overview")).toBeNull();
    expect(screen.queryByText("Contributors")).toBeNull();
    expect(container.querySelector('a[href="/topics-view"]')).toBeNull();
  });

  it("shows shared topics as links named by the topic title", async () => {
    mockGetShared.mockResolvedValue(sharedFixture);
    await open();
    const card = await screen.findByRole("link", { name: /topic title/i });
    expect(card).toHaveAttribute("href", "/shared-topics");
    expect(screen.queryByRole("button", { name: /topic title/i })).toBeNull();
    expect(screen.getByRole("link", { name: /^view all$/i })).toHaveAttribute("href", "/shared-topics");
  });

  it("shows skeletons while loading and an empty state afterwards", async () => {
    let resolve!: (v: unknown[]) => void;
    mockGetShared.mockReturnValue(new Promise((r) => (resolve = r)));
    render(<Home />);
    expect((await screen.findAllByTestId("shared-skeleton")).length).toBeGreaterThan(0);
    resolve([]);
    expect(await screen.findByText(/no shared topics yet/i)).toBeInTheDocument();
    expect(screen.queryAllByTestId("shared-skeleton")).toHaveLength(0);
    expect(screen.getByRole("link", { name: /find friends/i })).toHaveAttribute("href", "/friends");
    expect(screen.queryByRole("link", { name: /^view all$/i })).toBeNull();
  });

  it("degrades only the failing source: a rejected getTasks shows a dash tile and the rest renders", async () => {
    mockGetShared.mockResolvedValue(sharedFixture);
    mockGetTasks.mockRejectedValue(new Error("x"));
    await open();
    const tile = await screen.findByRole("link", { name: /open tasks: couldn't load/i });
    expect(tile).toHaveTextContent("-");
    expect(screen.getByRole("link", { name: /^topics: 2/i })).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /topic title/i })).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Open tasks" })).getByRole("alert")).toHaveTextContent(/couldn't load/i);
    expect(screen.getByText("Caching strategies")).toBeInTheDocument();
  });

  it("shows the topics error with Retry that reloads only topics", async () => {
    mockGetTopics.mockRejectedValueOnce(new Error("x"));
    render(<Home />);
    const region = await screen.findByRole("region", { name: "Continue where you left off" });
    const retry = await within(region).findByRole("button", { name: "Retry" });
    retry.click();
    expect(await screen.findByText("Caching strategies")).toBeInTheDocument();
    expect(mockGetTopics).toHaveBeenCalledTimes(2);
    expect(mockGetTasks).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["topics.enabled", "topics", { enabled: false }, /^topics:/i, "Continue where you left off", [getTopics, getSubjects]],
    ["notes.tasks", "notes", { tasks: false }, /^open tasks:/i, "Open tasks", [getTasks]],
    ["social.sharedTopics", "social", { sharedTopics: false }, /^shared with you:/i, "Shared with you", [getSharedTopics]],
  ])("hides the tile and section and does not fetch when %s is off", async (_n, group, value, tile, section, actions) => {
    mockFlags[group as string] = value as Record<string, boolean>;
    render(<Home />);
    await screen.findByRole("heading", { level: 1 });
    await waitFor(() => expect(screen.queryByRole("link", { name: tile })).toBeNull());
    expect(screen.queryByRole("region", { name: section })).toBeNull();
    for (const a of actions as jest.Mock[]) expect(a).not.toHaveBeenCalled();
  });

  it("hides the interview tile and skips its fetch unless enabled and progressTracking are on", async () => {
    mockInterviewFlags = { enabled: true, homeProgress: false, progressTracking: false };
    await open();
    expect(screen.queryByRole("link", { name: /interview average/i })).toBeNull();
    expect(mockProgress).not.toHaveBeenCalled();
  });

  it("shows the interview progress widget when enabled and homeProgress are on", async () => {
    mockInterviewFlags = { enabled: true, homeProgress: true, progressTracking: true, learningPlan: true };
    mockProgress.mockResolvedValue(progressFixture);
    await open();
    expect(await screen.findByRole("heading", { name: "Interview progress" })).toBeInTheDocument();
    await waitFor(() => expect(mockProgress).toHaveBeenCalled());
    expect(getMyLearningPlan).toHaveBeenCalled();
  });

  it.each([
    ["interview.enabled is off", { enabled: false, homeProgress: true, progressTracking: true, learningPlan: true }],
    ["interview.homeProgress is off", { enabled: true, homeProgress: false, progressTracking: true, learningPlan: true }],
    ["interview.homeProgress is missing", { enabled: true, progressTracking: true, learningPlan: true }],
  ])("hides the widget and makes no plan call when %s", async (_n, f) => {
    mockInterviewFlags = f;
    await open();
    expect(screen.queryByRole("region", { name: "Interview progress" })).toBeNull();
    expect(getMyLearningPlan).not.toHaveBeenCalled();
  });

  it("keeps the rest of the page when the widget data fails", async () => {
    mockGetShared.mockResolvedValue(sharedFixture);
    mockInterviewFlags = { enabled: true, homeProgress: true, progressTracking: true, learningPlan: true };
    mockProgress.mockRejectedValue(new Error("x"));
    (getMyLearningPlan as jest.Mock).mockRejectedValue(new Error("y"));
    await open();
    const region = await screen.findByRole("region", { name: "Interview progress" });
    expect(await within(region).findByRole("alert")).toBeInTheDocument();
    expect(await screen.findByRole("link", { name: /topic title/i })).toBeInTheDocument();
  });
});
