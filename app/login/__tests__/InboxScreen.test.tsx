import { act, fireEvent, render, screen } from "@testing-library/react";

const mockResend = jest.fn();
jest.mock("../../actions", () => ({ resendVerificationEmail: (...a: unknown[]) => mockResend(...a) }));

import InboxScreen from "../InboxScreen";

const ADDRESS = "name@example.com";
const ACCEPTED =
  "Request received. We send a new link only if this address is waiting to be confirmed. If nothing arrives in a few minutes, check spam or try again later.";
const LIMITED = "Too many requests. Please try again later.";
const FAILED = "Something went wrong. Please try again.";
const UNREACHABLE = "Couldn't reach the server. Check your connection and try again.";

function show(emailSent = true) {
  const onUseDifferentEmail = jest.fn();
  const onSignIn = jest.fn();
  const utils = render(
    <InboxScreen email={ADDRESS} emailSent={emailSent} onUseDifferentEmail={onUseDifferentEmail} onSignIn={onSignIn} />
  );
  return { ...utils, onUseDifferentEmail, onSignIn };
}
const resendButton = () => screen.getByRole("button", { name: "Resend email" });
const clickResend = () =>
  act(async () => {
    fireEvent.click(resendButton());
  });

beforeEach(() => mockResend.mockReset());

describe("sent", () => {
  it("AC-3.1 AC-3.2 says an email was sent to the address and what to do next, without claiming it arrived", () => {
    const { container } = show();
    const heading = screen.getByRole("heading", { level: 1, name: "Check your inbox" });
    expect(heading).toHaveFocus();
    expect(container).toHaveTextContent(`We sent an email to ${ADDRESS}. Open the link in it, then choose your password.`);
    expect(container).toHaveTextContent("It can take a few minutes. If you can't see it, check your spam folder.");
    expect(container).not.toHaveTextContent(/arrived|received|delivered|account was|already (exists|registered|signed)/i);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});

describe("not sent", () => {
  it("AC-3.1 AC-3.3 says the email could not be sent and offers resend, without sent wording", () => {
    const { container } = show(false);
    expect(screen.getByRole("heading", { level: 1, name: "We couldn't send your email" })).toHaveFocus();
    expect(container).toHaveTextContent(
      `We couldn't send an email to ${ADDRESS} just now. Choose Resend email to try again. You don't need to fill in the form again.`
    );
    expect(container).toHaveTextContent(
      "When an email arrives, open the link in it, then choose your password. Check your spam folder too."
    );
    expect(container).not.toHaveTextContent(/we sent|check your (email|inbox)/i);
    // The heading already says it, so the box is not announced a second time.
    expect(screen.queryByRole("alert")).toBeNull();
    expect(resendButton()).toBeEnabled();
  });
});

describe.each([true, false])("everyone (sent: %s)", (sent) => {
  it("AC-3.1 gets the reset line and both ways back, in keyboard order", () => {
    const { container, onUseDifferentEmail, onSignIn } = show(sent);
    expect(container).toHaveTextContent("Already have an account? Use your existing password or reset it.");
    expect(screen.getByRole("link", { name: "reset it" })).toHaveAttribute("href", "/forgot-password");
    const order = Array.from(container.querySelectorAll("a, button")).map((el) => el.textContent);
    expect(order).toEqual(["Resend email", "reset it", "Use a different email", "Sign in"]);
    fireEvent.click(screen.getByRole("button", { name: "Use a different email" }));
    expect(onUseDifferentEmail).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(onSignIn).toHaveBeenCalledTimes(1);
  });
});

describe("resend", () => {
  it("AC-3.8 is disabled while it runs and clears the earlier result", async () => {
    mockResend.mockResolvedValueOnce({ success: true, message: ACCEPTED });
    show();
    await clickResend();
    expect(screen.getByRole("status")).toHaveTextContent(ACCEPTED);

    let finish!: (v: unknown) => void;
    mockResend.mockReturnValueOnce(new Promise((r) => (finish = r)));
    await clickResend();
    expect(screen.getByRole("button", { name: "Sending..." })).toBeDisabled();
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    await act(async () => finish({ success: true, message: ACCEPTED }));
    expect(resendButton()).toBeEnabled();
    expect(mockResend.mock.calls).toEqual([[ADDRESS], [ADDRESS]]);
  });

  it.each([
    ["AC-3.9 accepted", () => mockResend.mockResolvedValue({ success: true, message: ACCEPTED }), ACCEPTED],
    ["AC-3.8 limited", () => mockResend.mockResolvedValue({ success: false, error: LIMITED }), LIMITED],
    ["AC-3.9 failed", () => mockResend.mockResolvedValue({ success: false, error: FAILED }), FAILED],
    ["AC-3.7 rejected", () => mockResend.mockRejectedValue(new Error("offline")), UNREACHABLE],
  ])("%s: shows the result and stays usable", async (_name, arrange, text) => {
    arrange();
    const { container } = show();
    await clickResend();
    expect(screen.getByRole("status")).toHaveTextContent(text);
    expect(resendButton()).toBeEnabled();
    // The app cannot say that a second email was sent, so the rest stays as it was.
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Check your inbox");
    expect(container).toHaveTextContent(`We sent an email to ${ADDRESS}.`);
  });

  it("AC-3.1 focus returns to the button when the request ends", async () => {
    let finish!: (v: unknown) => void;
    mockResend.mockReturnValue(new Promise((r) => (finish = r)));
    show();
    await clickResend();
    // Browsers drop focus from a button that becomes disabled.
    (document.activeElement as HTMLElement).blur();
    await act(async () => finish({ success: false, error: LIMITED }));
    expect(resendButton()).toHaveFocus();
  });

  it("AC-3.1 leaves focus alone when the user has moved on", async () => {
    let finish!: (v: unknown) => void;
    mockResend.mockReturnValue(new Promise((r) => (finish = r)));
    show();
    await clickResend();
    screen.getByRole("link", { name: "reset it" }).focus();
    await act(async () => finish({ success: true, message: ACCEPTED }));
    expect(screen.getByRole("link", { name: "reset it" })).toHaveFocus();
  });
});

describe("resend after the first email was not sent", () => {
  it("accepted: replaces the red box and its heading, without saying that an email was sent", async () => {
    mockResend.mockResolvedValue({ success: true, message: ACCEPTED });
    const { container } = show(false);
    await clickResend();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Check your inbox");
    expect(container).toHaveTextContent(
      `Look for an email to ${ADDRESS}. If it arrives, open the link in it, then choose your password.`
    );
    expect(container).toHaveTextContent("It can take a few minutes. If you can't see it, check your spam folder.");
    expect(screen.getByRole("status")).toHaveTextContent(ACCEPTED);
    expect(container).not.toHaveTextContent(/couldn't send|we sent|delivered/i);
  });

  it("refused: keeps the red box", async () => {
    mockResend.mockResolvedValue({ success: false, error: LIMITED });
    const { container } = show(false);
    await clickResend();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("We couldn't send your email");
    expect(container).toHaveTextContent(`We couldn't send an email to ${ADDRESS} just now.`);
    expect(screen.getByRole("status")).toHaveTextContent(LIMITED);
  });

  it("accepted, then refused: shows only the new error", async () => {
    mockResend.mockResolvedValueOnce({ success: true, message: ACCEPTED });
    const { container } = show(false);
    await clickResend();
    mockResend.mockResolvedValueOnce({ success: false, error: LIMITED });
    await clickResend();
    expect(screen.getByRole("status")).toHaveTextContent(LIMITED);
    expect(container).not.toHaveTextContent(/couldn't send|Request received/i);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Check your inbox");
  });

  it("accepted: focus returns to the same button", async () => {
    let finish!: (v: unknown) => void;
    mockResend.mockReturnValue(new Promise((r) => (finish = r)));
    show(false);
    const before = resendButton();
    await clickResend();
    (document.activeElement as HTMLElement).blur();
    await act(async () => finish({ success: true, message: ACCEPTED }));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Check your inbox");
    expect(resendButton()).toBe(before);
    expect(before).toHaveFocus();
  });
});
