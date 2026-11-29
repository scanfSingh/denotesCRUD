import { render, screen } from "@testing-library/react";
import Navigation from "@/app/components/Navigation";

jest.mock("next-auth/react", () => ({
  useSession: () => ({
    data: { user: { name: "Test User", email: "t@example.com" } },
    status: "authenticated",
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
jest.mock("@/app/components/ThemeToggle", () => ({ __esModule: true, default: () => null }));
jest.mock("@/app/components/EmailVerificationBanner", () => ({ __esModule: true, default: () => null }));
jest.mock("@/app/components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => jest.requireActual("@/lib/featureFlags").featureFlags,
}));

describe("Navigation", () => {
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
});
