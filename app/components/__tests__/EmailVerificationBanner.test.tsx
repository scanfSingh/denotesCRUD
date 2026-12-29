import { act, fireEvent, render, screen } from "@testing-library/react";

let user: Record<string, unknown> | null = null;
jest.mock("next-auth/react", () => ({ useSession: () => ({ data: user ? { user } : null }) }));
const mockResend = jest.fn();
jest.mock("../../actions", () => ({ resendVerificationEmail: (...a: unknown[]) => mockResend(...a) }));

import EmailVerificationBanner from "../EmailVerificationBanner";

const ACCEPTED =
  "Request received. We send a new link only if this address is waiting to be confirmed. If nothing arrives in a few minutes, check spam or try again later.";

const resend = () =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Resend Email" }));
  });

beforeEach(() => {
  user = { email: "a@b.co", emailVerified: false };
  mockResend.mockReset();
});

it("shows only for an unconfirmed password account", () => {
  const { container, rerender } = render(<EmailVerificationBanner />);
  expect(screen.getByText(/Please verify your email address/)).toBeInTheDocument();
  for (const other of [null, { ...user, emailVerified: true }, { ...user, provider: "google" }]) {
    user = other;
    rerender(<EmailVerificationBanner />);
    expect(container).toBeEmptyDOMElement();
  }
});

it.each([
  ["accepted", () => mockResend.mockResolvedValue({ success: true, message: ACCEPTED }), ACCEPTED, "text-gray-900"],
  [
    "limited",
    () => mockResend.mockResolvedValue({ success: false, error: "Too many requests. Please try again later." }),
    "Too many requests. Please try again later.",
    "text-red-700",
  ],
  [
    "failed",
    () => mockResend.mockResolvedValue({ success: false, error: "Something went wrong. Please try again." }),
    "Something went wrong. Please try again.",
    "text-red-700",
  ],
  [
    "rejected",
    () => mockResend.mockRejectedValue(new Error("offline")),
    "Couldn't reach the server. Check your connection and try again.",
    "text-red-700",
  ],
])("AC-3.9 %s: shows the shared text on a readable background", async (_name, arrange, text, colour) => {
  arrange();
  render(<EmailVerificationBanner />);
  await resend();
  expect(mockResend).toHaveBeenCalledWith("a@b.co");
  expect(screen.getByRole("status")).toHaveTextContent(text);
  expect(screen.getByText(text)).toHaveClass("bg-white", colour);
  expect(screen.getByRole("button", { name: "Resend Email" })).toBeEnabled();
});

it("AC-3.8 is disabled while it runs", async () => {
  mockResend.mockReturnValue(new Promise(() => {}));
  render(<EmailVerificationBanner />);
  await resend();
  expect(screen.getByRole("button", { name: "Sending..." })).toBeDisabled();
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});
