import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import Home from "@/app/page";
import { getSharedTopics } from "@/app/actions";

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
jest.mock("@/app/components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => ({
    ragChat: { enabled: true },
    interview: { enabled: false },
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
});

describe("Home page (guest)", () => {
  it("renders no blog section or link", async () => {
    render(<Home />);
    await waitFor(() => expect(screen.getByText("Connected")).toBeInTheDocument());
    expect(screen.queryByText(/latest posts/i)).toBeNull();
    expect(screen.queryByRole("link", { name: /blog/i })).toBeNull();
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
});
