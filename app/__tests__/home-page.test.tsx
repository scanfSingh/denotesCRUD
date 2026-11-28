import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Home from "@/app/page";
import { getSharedTopics } from "@/app/actions";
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
}));
jest.mock("@/app/interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn() }));
jest.mock("@/app/interview-learning-plan-actions", () => ({ getMyLearningPlan: jest.fn() }));
let mockInterviewFlags: Record<string, boolean> = { enabled: false };
jest.mock("@/app/components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({
    ragChat: { enabled: true },
    interview: mockInterviewFlags,
  }),
}));
jest.mock("@/app/components/Navigation", () => ({ __esModule: true, default: () => null }));
jest.mock("@/app/components/RagChatMainStage", () => ({ __esModule: true, default: () => null }));

const mockGetShared = getSharedTopics as jest.Mock;

const sharedFixture = [
  {
    _id: "s1",
    sharedBy: "u2",
    sharedByName: "Friend One",
    topics: [{ _id: "t1", title: "Topic Title", description: "<p>Hello</p>" }],
  },
];

beforeEach(() => {
  mockStatus = "unauthenticated";
  mockGetShared.mockReset();
  mockInterviewFlags = { enabled: false };
  (getMyInterviewProgress as jest.Mock).mockReset().mockResolvedValue({ trend: [], topics: [], suggestions: [], hasAnswerData: false });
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

  it("has a Topics tile and no link to the removed /topics-view page", () => {
    const { container } = render(<Home />);
    expect(container.querySelector('a[href="/topics-view"]')).toBeNull();
    expect(container.querySelector('a[href="/topics"]')).not.toBeNull();
  });

  it("toggles topic cards with Enter and Space and exposes aria-expanded", async () => {
    mockGetShared.mockResolvedValue(sharedFixture);
    render(<Home />);
    const card = await screen.findByRole("button", { name: /topic title/i });
    expect(card).toHaveAttribute("aria-expanded", "false");
    fireEvent.keyDown(card, { key: "Enter" });
    expect(card).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(card, { key: " " });
    expect(card).toHaveAttribute("aria-expanded", "false");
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
    expect(screen.getByRole("link", { name: /view all shared topics/i })).toHaveAttribute("href", "/shared-topics");
  });

  it("shows the interview progress widget when enabled and homeProgress are on", async () => {
    mockGetShared.mockResolvedValue([]);
    mockInterviewFlags = { enabled: true, homeProgress: true, progressTracking: true, learningPlan: true };
    render(<Home />);
    expect(await screen.findByText("Interview progress")).toBeInTheDocument();
    await waitFor(() => expect(getMyInterviewProgress).toHaveBeenCalled());
    expect(getMyLearningPlan).toHaveBeenCalled();
  });

  it.each([
    ["interview.enabled is off", { enabled: false, homeProgress: true, progressTracking: true, learningPlan: true }],
    ["interview.homeProgress is off", { enabled: true, homeProgress: false, progressTracking: true, learningPlan: true }],
    ["interview.homeProgress is missing", { enabled: true, progressTracking: true, learningPlan: true }],
  ])("hides the widget and makes no calls when %s", async (_n, f) => {
    mockGetShared.mockResolvedValue([]);
    mockInterviewFlags = f;
    render(<Home />);
    await screen.findByText(/no shared topics yet/i);
    expect(screen.queryByText("Interview progress")).toBeNull();
    expect(getMyInterviewProgress).not.toHaveBeenCalled();
    expect(getMyLearningPlan).not.toHaveBeenCalled();
  });

  it("keeps the rest of the page when the widget data fails", async () => {
    mockGetShared.mockResolvedValue(sharedFixture);
    mockInterviewFlags = { enabled: true, homeProgress: true, progressTracking: true, learningPlan: true };
    (getMyInterviewProgress as jest.Mock).mockRejectedValue(new Error("x"));
    (getMyLearningPlan as jest.Mock).mockRejectedValue(new Error("y"));
    render(<Home />);
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(await screen.findByRole("button", { name: /topic title/i })).toBeInTheDocument();
  });
});
