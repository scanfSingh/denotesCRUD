import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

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

const CONFIRM_FIRST =
  "Please confirm your email first. Open the link we emailed you and choose your password there.";

function submit() {
  fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: "a@b.co" } });
  fireEvent.change(screen.getByLabelText(/Password/), { target: { value: "Password1" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
}

beforeEach(() => jest.clearAllMocks());

it("AC-2.11 shows the confirm message and resend button for email_not_verified", async () => {
  mockSignIn.mockResolvedValue({ error: "CredentialsSignin", code: "email_not_verified" });
  mockResend.mockResolvedValue({ success: true, message: "GENERIC-MSG" });
  render(<LoginPage />);
  submit();
  expect(await screen.findByText(CONFIRM_FIRST)).toBeInTheDocument();
  expect(document.activeElement).toHaveTextContent(CONFIRM_FIRST);
  expect(document.activeElement).toContainElement(screen.getByRole("button", { name: "Send a new link" }));
  expect(screen.queryByRole("alert")).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Send a new link" }));
  await waitFor(() => expect(mockResend).toHaveBeenCalledWith("a@b.co"));
  expect(await screen.findByText("GENERIC-MSG")).toBeInTheDocument();
});

it("shows the generic error and no resend button for other failures", async () => {
  mockSignIn.mockResolvedValue({ error: "CredentialsSignin", code: "credentials" });
  render(<LoginPage />);
  submit();
  expect(await screen.findByText("Invalid email or password")).toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Send a new link" })).toBeNull();
});

describe("resend from the sign-in error", () => {
  const ACCEPTED =
    "Request received. We send a new link only if this address is waiting to be confirmed. If nothing arrives in a few minutes, check spam or try again later.";
  const resendButton = () => screen.getByRole("button", { name: "Send a new link" });

  async function showOffer() {
    mockSignIn.mockResolvedValue({ error: "CredentialsSignin", code: "email_not_verified" });
    render(<LoginPage />);
    submit();
    await screen.findByText(CONFIRM_FIRST);
  }
  const clickResend = () =>
    act(async () => {
      fireEvent.click(resendButton());
    });

  it("AC-3.9 replaces the error with the accepted text, which does not pulse", async () => {
    let finish!: (v: unknown) => void;
    mockResend.mockReturnValue(new Promise((r) => (finish = r)));
    await showOffer();
    await clickResend();
    expect(screen.getByRole("button", { name: "Sending..." })).toBeDisabled();
    await act(async () => finish({ success: true, message: ACCEPTED }));
    const box = screen.getByRole("status");
    expect(box).toHaveTextContent(ACCEPTED);
    expect(document.activeElement).toContainElement(box);
    expect(box.className).not.toContain("animate-pulse");
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it.each([
    [
      "AC-3.8 limited",
      () => mockResend.mockResolvedValue({ success: false, error: "Too many requests. Please try again later." }),
      "Too many requests. Please try again later.",
    ],
    [
      "AC-3.7 rejected",
      () => mockResend.mockRejectedValue(new Error("offline")),
      "Couldn't reach the server. Check your connection and try again.",
    ],
  ])("%s: shows the text and keeps the button", async (_name, arrange, text) => {
    arrange();
    await showOffer();
    await clickResend();
    expect(document.activeElement).toHaveTextContent(text);
    expect(resendButton()).toBeEnabled();
  });

  it("is not offered with a later wrong-details error, or after switching forms", async () => {
    await showOffer();
    mockSignIn.mockResolvedValue({ error: "CredentialsSignin", code: "credentials" });
    submit();
    expect(await screen.findByText("Invalid email or password")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Send a new link" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "create a new account" }));
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
