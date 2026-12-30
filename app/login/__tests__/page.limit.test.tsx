import { act, fireEvent, render, screen } from "@testing-library/react";

jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), refresh: jest.fn(), replace: jest.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
const mockSignIn = jest.fn();
jest.mock("next-auth/react", () => ({
  signIn: (...a: unknown[]) => mockSignIn(...a),
  useSession: () => ({ data: null, status: "unauthenticated" }),
}));
jest.mock("../../actions", () => ({ registerUser: jest.fn(), resendVerificationEmail: jest.fn() }));
jest.mock("../../invite-actions", () => ({ redeemInviteAction: jest.fn(), stashInviteForOAuth: jest.fn() }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import LoginPage from "../page";

const LIMIT_TEXT = "Too many sign-in attempts. Wait 15 minutes, reset your password, or continue with Google.";
const email = () => screen.getByLabelText(/Email address/);
const password = () => screen.getByLabelText(/Password/) as HTMLInputElement;

async function submit() {
  render(<LoginPage />);
  fireEvent.change(email(), { target: { value: "a@b.co" } });
  fireEvent.change(password(), { target: { value: "Password1" } });
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  });
}

beforeEach(() => jest.clearAllMocks());

describe("AC-1.6 attempt limit", () => {
  beforeEach(() => mockSignIn.mockResolvedValue({ error: "CredentialsSignin", code: "too_many_attempts" }));

  it("AC-1.6 focuses the message, which links to the reset page and is not also an alert", async () => {
    await submit();
    expect(document.activeElement).toHaveTextContent(LIMIT_TEXT);
    expect(document.activeElement).toHaveAttribute("tabindex", "-1");
    expect(document.activeElement).toContainElement(screen.getByRole("link", { name: "reset your password" }));
    expect(screen.getByRole("link", { name: "reset your password" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("AC-1.6 keeps the typed details and every way to continue", async () => {
    await submit();
    expect(email()).toHaveValue("a@b.co");
    expect(password()).toHaveValue("Password1");
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeEnabled();
    expect(screen.getByRole("link", { name: "Forgot password?" })).toBeInTheDocument();
  });
});

it("focuses the password and selects its text after wrong details", async () => {
  mockSignIn.mockResolvedValue({ error: "CredentialsSignin", code: "credentials" });
  await submit();
  expect(screen.getByRole("alert")).toHaveTextContent("Invalid email or password");
  expect(password()).toHaveFocus();
  expect([password().selectionStart, password().selectionEnd]).toEqual([0, "Password1".length]);
});

it("returns focus to the button when the server is not reached", async () => {
  mockSignIn.mockRejectedValue(new Error("offline"));
  await submit();
  expect(screen.getByRole("alert")).toHaveTextContent("Couldn't reach the server.");
  expect(screen.getByRole("button", { name: "Sign in" })).toHaveFocus();
});
