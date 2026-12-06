import { render, screen } from "@testing-library/react";
import Navigation from "@/app/components/Navigation";
import { featureFlags } from "@/lib/featureFlags";

jest.mock("next-auth/react", () => ({
  useSession: () => ({ data: { user: { name: "T", email: "t@example.com" } }, status: "authenticated" }),
  signOut: jest.fn(),
}));
jest.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn().mockResolvedValue(false) }));
jest.mock("@/app/announcements-actions", () => ({
  getWhatsNew: jest.fn().mockResolvedValue({ items: [], unreadCount: 0, featureEmails: true }),
  markAnnouncementsRead: jest.fn().mockResolvedValue({ success: true, unreadCount: 0 }),
  setFeatureEmailsPreference: jest.fn().mockResolvedValue({ success: true }),
}));
jest.mock("@/app/components/ThemeToggle", () => ({ __esModule: true, default: () => null }));
jest.mock("@/app/components/EmailVerificationBanner", () => ({ __esModule: true, default: () => null }));
jest.mock("@/app/components/FeatureFlagsProvider", () => ({
  useFeatureFlags: () => jest.requireActual("@/lib/featureFlags").featureFlags,
}));

describe("Navigation legacy links", () => {
  it("has no inventory or families link and keeps Tasks", () => {
    render(<Navigation />);
    const hrefs = screen.getAllByRole("link").map((l) => l.getAttribute("href"));
    expect(hrefs).not.toContain("/inventory");
    expect(hrefs).not.toContain("/families");
    if (featureFlags.navigation.tasks) expect(hrefs).toContain("/crud");
  });

  it("flags for removed pages are gone", () => {
    expect(featureFlags.social).not.toHaveProperty("families");
    expect(featureFlags.navigation).not.toHaveProperty("inventory");
    expect(featureFlags.navigation).not.toHaveProperty("families");
  });
});
