import { render, screen, waitFor, within } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import Home from "@/app/components/home/HomeClient";
import Page from "@/app/page";
import { auth } from "@/lib/auth";
import { getSharedTopics, getSubjects, getTasks, getTopics, testDatabaseConnection } from "@/app/actions";
import { getMyInterviewProgress } from "@/app/interview-progress-actions";
import { getMyLearningPlan } from "@/app/interview-learning-plan-actions";

import { PrivacyLinkProvider } from "@/app/components/PrivacyLink";
let mockStatus: "authenticated" | "unauthenticated" | "loading" = "unauthenticated";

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
// The aggregate runs on the server; here it fans out to the mocked loaders so
// the page-level assertions on each data source stay unchanged.
jest.mock("@/app/home-actions", () => {
  const actions = jest.requireMock("@/app/actions");
  const progress = jest.requireMock("@/app/interview-progress-actions");
  const plan = jest.requireMock("@/app/interview-learning-plan-actions");
  const daily = jest.requireMock("@/app/daily-practice-actions");
  const section = async (wanted: boolean, load: () => Promise<unknown>) => {
    if (!wanted) return { status: "idle" };
    try {
      return { status: "ready", data: await load() };
    } catch {
      return { status: "error" };
    }
  };
  return {
    getHomeDashboard: async (r: Record<string, boolean>) => ({
      topics: await section(r.topics, () => actions.getTopics()),
      subjects: await section(r.topics, () => actions.getSubjects()),
      tasks: await section(r.tasks, () => actions.getTasks()),
      shared: await section(r.shared, () => actions.getSharedTopics()),
      interview: await section(r.interview, async () => (await progress.getMyInterviewProgress())?.trend ?? []),
      jobReady: { status: "idle" },
      readiness: { status: "idle" },
      dailyPractice: await section(r.dailyPractice, () => daily.getTodayPractice()),
      interviewProgress: await section(r.interviewProgress, () => progress.getMyInterviewProgress()),
      learningPlan: await section(r.learningPlan, () => plan.getMyLearningPlan()),
    }),
  };
});
jest.mock("@/app/interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn() }));
jest.mock("@/app/interview-learning-plan-actions", () => ({ getMyLearningPlan: jest.fn() }));
jest.mock("@/app/daily-practice-actions", () => ({ getTodayPractice: jest.fn().mockResolvedValue(null), submitDailyPractice: jest.fn() }));
let mockInterviewFlags: Record<string, boolean> = { enabled: false };
let mockFlags: Record<string, Record<string, boolean>>;
jest.mock("@/app/components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({ ...mockFlags, interview: mockInterviewFlags }),
}));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
jest.mock("@/app/feature-flags-actions", () => ({ getAllFeatureFlags: jest.fn(async () => mockFlags) }));
jest.mock("@/app/components/Navigation", () => ({
  __esModule: true,
  default: () => <div data-testid="global-nav" />,
}));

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
  topics: { enabled: true, viewPage: true, sharing: true },
  notes: { tasks: true, richTextEditor: true },
  audioNotes: { enabled: true },
  social: { sharedTopics: true, friends: true },
  jobReady: { cvOnboarding: true, interviewFeedback: true },
});
const jobReadyInterview = { enabled: true, progressTracking: true, jobReadyVerdict: true, learningPlan: true };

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
  it("shows the nav logo link and a decorative footer mark", () => {
    const { container } = render(<Home />);
    expect(screen.getByRole("link", { name: "denotes" })).toHaveAttribute("href", "/");
    const footerSvg = container.querySelector("footer svg");
    expect(footerSvg).not.toBeNull();
    expect(footerSvg).toHaveAttribute("aria-hidden", "true");
  });

  it("has exactly one h1, one Main nav and no global Navigation", () => {
    render(<Home />);
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveAccessibleName("Your notes, organised and connected."); // interviews off: study variant
    expect(screen.queryByTestId("global-nav")).toBeNull();
    expect(screen.getAllByRole("navigation", { name: "Main" })).toHaveLength(1);
  });

  it("shows the job-ready h1 when the job-ready flags are on", () => {
    mockInterviewFlags = jobReadyInterview;
    render(<Home />);
    expect(screen.getByRole("heading", { level: 1 })).toHaveAccessibleName("Get job ready, one interview at a time.");
    expect(screen.queryByTestId("global-nav")).toBeNull();
  });

  it("renders no blog section or link", () => {
    render(<Home />);
    expect(screen.queryByText(/latest posts/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /blog/i })).toBeNull();
  });

  it("shows no interview progress widget and calls no progress actions", () => {
    mockInterviewFlags = { enabled: true, homeProgress: true, progressTracking: true, learningPlan: true };
    render(<Home />);
    expect(screen.queryByText("Interview progress")).toBeNull();
    expect(getMyInterviewProgress).not.toHaveBeenCalled();
    expect(getMyLearningPlan).not.toHaveBeenCalled();
  });

  it("does not call testDatabaseConnection and shows no status pill or Demo link", () => {
    const { container } = render(<Home />);
    expect(testDatabaseConnection).not.toHaveBeenCalled();
    expect(screen.queryByText("Connected")).toBeNull();
    expect(screen.queryByText(/connection failed/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /demo/i })).toBeNull();
    expect(container.innerHTML).not.toMatch(/bg-gradient|bg-clip-text|text-transparent|text-slate-500/);
  });

  it("gives the also-row and step icons aria-hidden and different accent colours", () => {
    mockInterviewFlags = jobReadyInterview;
    const { container } = render(<Home />);
    const svgs = Array.from(container.querySelectorAll("li svg"));
    expect(svgs).toHaveLength(4); // the also-in-denotes row: tasks, share, link, private
    svgs.forEach((svg) => expect(svg).toHaveAttribute("aria-hidden", "true"));
    container.querySelectorAll("svg").forEach((svg) => expect(svg).toHaveAttribute("aria-hidden", "true"));
    const colours = svgs.map((el) => (el.getAttribute("class") || "").match(/text-[a-z]+-\d+/)?.[0]);
    expect(new Set(colours).size).toBeGreaterThan(1);
  });

  it("has no assistant content even with ragChat.enabled on, and keeps the other sections", () => {
    const { container } = render(<Home />);
    expect(screen.queryByText(/new: ai assistant/i)).toBeNull();
    expect(screen.queryByText(/ai assistant/i)).toBeNull();
    expect(screen.queryByText(/chat with an ai/i)).toBeNull();
    expect(screen.queryByText(/denotes assistant/i)).toBeNull();
    expect(screen.queryByText(/assistant/i)).toBeNull();
    expect(screen.getByText(/write topics, link related ideas/i)).toBeInTheDocument(); // study variant
    expect(screen.queryByRole("heading", { name: "Everything for learning in one place" })).toBeNull();
    expect(screen.getByRole("heading", { name: "Ready to get started?" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Also in denotes" })).toBeInTheDocument();
    expect(screen.getByText("Tasks")).toBeInTheDocument();
    expect(container.querySelector("footer")).not.toBeNull();
  });

  it("AC-1.1 AC-1.2 links Get started and the step CTA to create account, Sign in to sign-in, with 44px targets", () => {
    mockInterviewFlags = jobReadyInterview;
    const { container } = render(<Home />);
    const started = screen.getAllByRole("link", { name: /get started/i });
    expect(started.length).toBeGreaterThanOrEqual(4); // nav, hero, CTA band, footer
    [...started, screen.getByRole("link", { name: "Start with step 1" })].forEach((l) =>
      expect(l).toHaveAttribute("href", "/login?mode=signup")
    );
    screen.getAllByRole("link", { name: /sign in/i }).forEach((l) => expect(l).toHaveAttribute("href", "/login"));
    screen.getAllByRole("link").forEach((l) => expect(l.className).toContain("min-h-11"));
    expect(screen.getByRole("heading", { name: "Ready for your first mock interview?" })).toBeInTheDocument();
    expect(container.querySelector('a[href*="register"], a[href*="app-demo"]')).toBeNull();
  });

});

describe("Home page (loading)", () => {
  it("shows only the loader: no guest or signed-in UI", () => {
    mockStatus = "loading";
    render(<Home />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking your session…");
    expect(screen.queryByRole("link", { name: /sign in/i })).toBeNull();
    expect(screen.queryByRole("link", { name: /get started/i })).toBeNull();
    expect(screen.queryByTestId("global-nav")).toBeNull();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });

  it("shows no loader for guests", () => {
    render(<Home />);
    expect(screen.queryByRole("status")).toBeNull();
    expect(screen.getAllByRole("link", { name: /sign in/i }).length).toBeGreaterThan(0);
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

  it("keeps the global Navigation and signed-in footer links, without guest content", async () => {
    const { container } = await open();
    expect(screen.getByTestId("global-nav")).toBeInTheDocument();
    const footer = container.querySelector("footer") as HTMLElement;
    for (const name of ["Tasks", "Topics", "Friends"]) {
      expect(within(footer).getByRole("link", { name })).toBeInTheDocument();
    }
    expect(within(footer).queryByRole("link", { name: /sign in/i })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Everything for learning in one place" })).toBeNull();
    expect(testDatabaseConnection).not.toHaveBeenCalled();
  });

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
    expect(screen.getByRole("link", { name: "Shared with you: 2, from 2 people" })).toHaveAttribute("href", "/topics?mode=view&shared=1");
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
    expect(card).toHaveAttribute("href", "/topics?mode=view&shared=1&topicId=t1");
    expect(screen.queryByRole("button", { name: /topic title/i })).toBeNull();
    expect(screen.getByRole("link", { name: /^view all$/i })).toHaveAttribute("href", "/topics?mode=view&shared=1");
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

describe("Home page (server render)", () => {
  const html = async () => {
    mockStatus = "loading"; // useSession is always loading during server rendering
    const node = document.createElement("div");
    node.innerHTML = renderToString(await Page());
    return node;
  };

  it("has the landing page text and exactly one h1 for a signed-out request, with JSON-LD", async () => {
    mockInterviewFlags = jobReadyInterview;
    (auth as jest.Mock).mockResolvedValue(null);
    const node = await html();
    expect(node.querySelectorAll("h1")).toHaveLength(1);
    expect(node.querySelector("h1")).toHaveTextContent("Get job ready, one interview at a time.");
    expect(node.querySelector('[role="status"]')).toBeNull();
    expect(node.querySelector('script[type="application/ld+json"]')).not.toBeNull();
  });

  it("treats a session read error as signed out", async () => {
    (auth as jest.Mock).mockRejectedValue(new Error("x"));
    expect((await html()).querySelector("[data-guest-home]")).not.toBeNull();
  });

  it("shows the loader, no landing page and no JSON-LD for a signed-in request", async () => {
    (auth as jest.Mock).mockResolvedValue({ user: { id: "u1" } });
    const node = await html();
    expect(node.querySelector('[role="status"]')).not.toBeNull();
    expect(node.querySelector("[data-guest-home]")).toBeNull();
    expect(node.querySelector('script[type="application/ld+json"]')).toBeNull();
  });
});

describe("privacy link for a signed-in user", () => {
  it("follows Friends in the footer while published", async () => {
    mockStatus = "authenticated";
    render(<PrivacyLinkProvider published><Home /></PrivacyLinkProvider>);
    const link = await screen.findByRole("link", { name: "Privacy" });
    expect(link).toHaveAttribute("href", "/privacy");
    expect(link.previousElementSibling).toHaveTextContent("Friends");
  });
});

it("links a signed-in user to the denotes LinkedIn Page in the footer", async () => {
  mockStatus = "authenticated";
  render(<Home />);
  expect(await screen.findByRole("link", { name: /follow on linkedin/i })).toHaveAttribute(
    "href",
    "https://www.linkedin.com/company/144311869/"
  );
});
