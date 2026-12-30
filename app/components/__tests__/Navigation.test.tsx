import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { getWhatsNew } from "@/app/announcements-actions";
import { isCurrentUserAdmin } from "@/app/actions";
import Navigation from "@/app/components/Navigation";
import { registerLeaveGuard } from "@/app/components/leaveGuard";
import { signOut } from "next-auth/react";

let mockStatus: "authenticated" | "unauthenticated" | "loading" = "authenticated";
jest.mock("next-auth/react", () => ({
  useSession: () => ({
    data: mockStatus === "authenticated" ? { user: { name: "Test User", email: "t@example.com" } } : null,
    status: mockStatus,
  }),
  signOut: jest.fn(),
}));
jest.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: jest.fn() }),
}));
jest.mock("@/app/actions", () => ({
  isCurrentUserAdmin: jest.fn().mockResolvedValue(false),
}));
jest.mock("@/app/announcements-actions", () => ({
  getWhatsNew: jest.fn().mockResolvedValue({ items: [], unreadCount: 0, featureEmails: true }),
  markAnnouncementsRead: jest.fn().mockResolvedValue({ success: true, unreadCount: 0 }),
  setFeatureEmailsPreference: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock("@/app/components/ThemeToggle", () => ({ __esModule: true, default: () => null }));
jest.mock("@/app/components/EmailVerificationBanner", () => ({ __esModule: true, default: () => null }));
let mockFlagPatch: (flags: any) => void = () => {};
jest.mock("@/app/components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => {
    const flags = JSON.parse(JSON.stringify(jest.requireActual("@/lib/featureFlags").featureFlags));
    mockFlagPatch(flags);
    return flags;
  },
}));

beforeEach(() => {
  mockStatus = "authenticated";
  mockFlagPatch = () => {};
});

describe("Navigation", () => {
  it("shows no Login link and no account controls while loading", () => {
    mockStatus = "loading";
    render(<Navigation />);
    expect(screen.queryByRole("link", { name: /login/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /logout/i })).toBeNull();
  });

  it("AC-1.2 shows a Login link to /login when unauthenticated, on desktop and mobile", () => {
    mockStatus = "unauthenticated";
    render(<Navigation />);
    expect(screen.getByRole("link", { name: /login/i })).toHaveAttribute("href", "/login");
    fireEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
    const links = screen.getAllByRole("link", { name: /login/i });
    expect(links).toHaveLength(2);
    links.forEach((l) => expect(l).toHaveAttribute("href", "/login"));
  });

  it("hides Login when authenticated", () => {
    render(<Navigation />);
    expect(screen.queryByRole("link", { name: /login/i })).toBeNull();
  });

  it("renders no Blog link", () => {
    render(<Navigation />);
    expect(screen.queryAllByRole("link", { name: /blog/i })).toHaveLength(0);
  });

  it("has a single Topics entry to /topics and no View entry", () => {
    render(<Navigation />);
    const topicLinks = screen.getAllByRole("link").filter((l) => l.getAttribute("href") === "/topics");
    expect(topicLinks.length).toBeGreaterThan(0);
    topicLinks.forEach((l) => expect(l).toHaveTextContent(/topics/i));
    expect(screen.queryAllByRole("link", { name: /^\W*view\W*$/i })).toHaveLength(0);
    expect(
      screen.getAllByRole("link").filter((l) => l.getAttribute("href") === "/topics-view")
    ).toHaveLength(0);
  });

  it("has no Shared link and nothing points at /shared-topics", () => {
    render(<Navigation />);
    expect(screen.queryAllByRole("link", { name: /^\W*shared\W*$/i })).toHaveLength(0);
    expect(
      screen.getAllByRole("link").filter((l) => l.getAttribute("href") === "/shared-topics")
    ).toHaveLength(0);
  });

  it("brand link shows the 32px mark next to the denotes wordmark", () => {
    render(<Navigation />);
    const brand = screen.getByRole("link", { name: "denotes" });
    expect(brand).toHaveAttribute("href", "/");
    const svg = brand.querySelector("svg");
    expect(svg).not.toBeNull();
    expect(svg).toHaveAttribute("width", "32");
    expect(brand).toHaveTextContent("denotes");
  });

  it("shows a Job Match link to /job-match when the flags are on", () => {
    render(<Navigation />);
    expect(screen.getAllByRole("link", { name: /job match/i })[0]).toHaveAttribute("href", "/job-match");
  });

  describe("What's new bell", () => {
    const unread = (n: number) =>
      (getWhatsNew as jest.Mock).mockResolvedValue({ items: [], unreadCount: n, featureEmails: true });

    it("shows a bell with the unread count in its name and a 9+ cap", async () => {
      unread(12);
      render(<Navigation />);
      const bells = await screen.findAllByRole("button", { name: "What's new, 12 unread" });
      expect(bells.length).toBeGreaterThan(0);
      expect(bells[0]).toHaveClass("min-h-11", "min-w-11");
      await waitFor(() => expect(screen.getAllByText("9+").length).toBeGreaterThan(0));
    });

    it("hides the badge at 0 unread", async () => {
      unread(0);
      render(<Navigation />);
      expect((await screen.findAllByRole("button", { name: "What's new, 0 unread" })).length).toBeGreaterThan(0);
      expect(screen.queryByText("9+")).toBeNull();
      expect(screen.queryByText("0")).toBeNull();
    });

    it("renders no bell when signed out", () => {
      mockStatus = "unauthenticated";
      render(<Navigation />);
      expect(screen.queryByRole("button", { name: /what's new/i })).toBeNull();
    });

    it.each([
      ["announcements.enabled", (f: any) => (f.announcements.enabled = false)],
      ["navigation.announcements", (f: any) => (f.navigation.announcements = false)],
    ])("renders no bell when %s is off", (_name, patch) => {
      mockFlagPatch = patch;
      render(<Navigation />);
      expect(screen.queryByRole("button", { name: /what's new/i })).toBeNull();
    });
  });

  describe("page-load calls", () => {
    beforeEach(() => {
      (getWhatsNew as jest.Mock).mockClear();
      (isCurrentUserAdmin as jest.Mock).mockReset().mockResolvedValue(false);
    });

    it("calls getWhatsNew once even though both layouts render a bell", async () => {
      render(<Navigation />);
      await screen.findAllByRole("button", { name: /what's new/i });
      expect(getWhatsNew).toHaveBeenCalledTimes(1);
    });

    it("does not check admin status on mount", async () => {
      render(<Navigation />);
      await screen.findAllByRole("button", { name: /what's new/i });
      expect(isCurrentUserAdmin).not.toHaveBeenCalled();
      expect(screen.queryByRole("link", { name: /admin/i })).toBeNull();
    });

    it("checks admin once when the mobile menu opens and shows the Admin link", async () => {
      (isCurrentUserAdmin as jest.Mock).mockResolvedValue(true);
      render(<Navigation />);
      const toggle = screen.getByRole("button", { name: "Toggle menu" });
      fireEvent.click(toggle);
      expect(await screen.findByRole("link", { name: /admin/i })).toHaveAttribute("href", "/admin");
      fireEvent.click(toggle);
      fireEvent.click(toggle);
      expect(isCurrentUserAdmin).toHaveBeenCalledTimes(1);
    });

    it("does not show the Admin link for non-admins after opening the menu", async () => {
      render(<Navigation />);
      fireEvent.click(screen.getByRole("button", { name: "Toggle menu" }));
      await waitFor(() => expect(isCurrentUserAdmin).toHaveBeenCalledTimes(1));
      expect(screen.queryByRole("link", { name: /admin/i })).toBeNull();
    });
  });
});

describe("widths", () => {
  it("switches from the menu to the links at lg, and the menu scrolls to its last entry", async () => {
    (isCurrentUserAdmin as jest.Mock).mockResolvedValue(true);
    const { container } = render(<Navigation />);
    const bar = container.querySelector("nav")!;
    const links = within(bar).getByRole("link", { name: "Topics" }).parentElement!;
    expect(links).toHaveClass("hidden", "lg:flex");
    const toggle = screen.getByRole("button", { name: "Toggle menu" });
    expect(toggle.parentElement).toHaveClass("lg:hidden");
    fireEvent.click(toggle);
    const admin = await screen.findByRole("link", { name: /admin/i });
    const menu = admin.closest(".absolute") as HTMLElement;
    expect(menu).toHaveClass("lg:hidden", "max-h-[calc(100dvh-4rem)]", "overflow-y-auto");
    [links, toggle.parentElement!, menu].forEach((el) => expect(el.className).not.toContain("md:"));
    const hrefs = within(menu).getAllByRole("link").map((l) => l.getAttribute("href"));
    within(links).getAllByRole("link").forEach((l) => expect(hrefs).toContain(l.getAttribute("href")));
    expect(hrefs).toEqual(expect.arrayContaining(["/profile", "/friends", "/admin"]));
    expect(within(menu).getByRole("button", { name: /logout/i })).toBeInTheDocument();
  });
});

describe("signing out with a leave question", () => {
  const openMenu = {
    "mobile menu": () => fireEvent.click(screen.getByRole("button", { name: /toggle|menu/i })),
    "profile card": () => fireEvent.mouseEnter(screen.getByRole("link", { name: /profile/i })),
  };
  afterEach(() => (signOut as jest.Mock).mockClear());

  it.each(Object.keys(openMenu) as (keyof typeof openMenu)[])("%s asks before the session ends", async (menu) => {
    let answer!: (leave: boolean) => void;
    const ask = jest.fn(() => new Promise<boolean>((resolve) => (answer = resolve)));
    const remove = registerLeaveGuard(ask);
    render(<Navigation />);
    openMenu[menu]();
    fireEvent.click(screen.getByRole("button", { name: /sign out|logout/i }));
    expect(ask).toHaveBeenCalledTimes(1);
    await act(async () => answer(false));
    expect(signOut).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: /sign out|logout/i }));
    await act(async () => answer(true));
    expect(signOut).toHaveBeenCalledTimes(1);
    remove();
  });

  it("signs out at once when no page asks", async () => {
    render(<Navigation />);
    openMenu["mobile menu"]();
    fireEvent.click(screen.getByRole("button", { name: /sign out|logout/i }));
    await waitFor(() => expect(signOut).toHaveBeenCalledWith({ callbackUrl: "/" }));
  });
});
