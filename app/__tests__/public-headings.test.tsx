import { render, screen } from "@testing-library/react";
import LoginPage from "@/app/login/page";
import ForgotPasswordPage from "@/app/forgot-password/page";
import ResetPasswordPage from "@/app/reset-password/page";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn() }),
  useSearchParams: () => new URLSearchParams("token=t"),
}));
jest.mock("next-auth/react", () => ({ signIn: jest.fn(), useSession: () => ({ data: null, status: "unauthenticated" }) }));
jest.mock("@/app/actions", () => ({
  registerUser: jest.fn(),
  resendVerificationEmail: jest.fn(),
  requestPasswordReset: jest.fn(),
  resetPassword: jest.fn(),
  validateResetToken: jest.fn().mockResolvedValue({ valid: true }),
}));
jest.mock("@/app/invite-actions", () => ({ redeemInviteAction: jest.fn(), stashInviteForOAuth: jest.fn() }));
jest.mock("@/app/components/Navigation", () => ({ __esModule: true, default: () => null }));

describe("public auth pages", () => {
  it.each([
    ["/login", LoginPage],
    ["/forgot-password", ForgotPasswordPage],
    ["/reset-password", ResetPasswordPage],
  ])("%s has exactly one h1", async (_route, Page) => {
    render(<Page />);
    expect(await screen.findAllByRole("heading", { level: 1 })).toHaveLength(1);
  });
});
