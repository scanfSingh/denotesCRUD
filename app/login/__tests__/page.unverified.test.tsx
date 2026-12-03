import { fireEvent, render, screen, waitFor } from "@testing-library/react";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn(), replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
const mockSignIn = jest.fn();
jest.mock("next-auth/react", () => ({
  signIn: (...a: unknown[]) => mockSignIn(...a),
  useSession: () => ({ data: null, status: "unauthenticated" }),
}));
const mockResend = jest.fn();
jest.mock("../../actions", () => ({
  registerUser: jest.fn(),
  resendVerificationEmail: (...a: unknown[]) => mockResend(...a),
}));
jest.mock("../../invite-actions", () => ({ redeemInviteAction: jest.fn(), stashInviteForOAuth: jest.fn() }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import LoginPage from "../page";

function submit() {
  fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: "a@b.co" } });
  fireEvent.change(screen.getByLabelText(/Password/), { target: { value: "Password1" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

beforeEach(() => jest.clearAllMocks());

it("shows the verify message and resend button for email_not_verified", async () => {
  mockSignIn.mockResolvedValue({ error: "CredentialsSignin", code: "email_not_verified" });
  mockResend.mockResolvedValue({ success: true, message: "GENERIC-MSG" });
  render(<LoginPage />);
  submit();
  expect(await screen.findByText("Please verify your email first")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Resend verification email" }));
  await waitFor(() => expect(mockResend).toHaveBeenCalledWith("a@b.co"));
  expect(await screen.findByText("GENERIC-MSG")).toBeInTheDocument();
});

it("shows the generic error and no resend button for other failures", async () => {
  mockSignIn.mockResolvedValue({ error: "CredentialsSignin", code: "credentials" });
  render(<LoginPage />);
  submit();
  expect(await screen.findByText("Invalid email or password")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Resend verification email" })).toBeNull();
});
