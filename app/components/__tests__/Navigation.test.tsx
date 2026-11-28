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
});
