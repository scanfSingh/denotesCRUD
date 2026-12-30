import { act, fireEvent, render, screen } from "@testing-library/react";

const TOKEN = "a".repeat(64);
const ADDRESS = "name@example.com";
const UNREACHABLE = "Couldn't reach the server. Check your connection and try again.";
const FAILED = "Something went wrong. Please try again.";

let params = new URLSearchParams();
const mockRouter = { push: jest.fn(), refresh: jest.fn(), replace: jest.fn() };
jest.mock("next/navigation", () => ({ useRouter: () => mockRouter, useSearchParams: () => params }));
const mockSignIn = jest.fn();
const mockSignOut = jest.fn();
jest.mock("next-auth/react", () => ({
  signIn: (...a: unknown[]) => mockSignIn(...a),
  signOut: (...a: unknown[]) => mockSignOut(...a),
}));
const mockCheck = jest.fn();
const mockConfirm = jest.fn();
jest.mock("../../account-link-actions", () => ({
  checkConfirmationLink: (...a: unknown[]) => mockCheck(...a),
  confirmAccountAction: (...a: unknown[]) => mockConfirm(...a),
}));
const mockResend = jest.fn();
jest.mock("../../actions", () => ({ resendVerificationEmail: (...a: unknown[]) => mockResend(...a) }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import VerifyEmailPage from "../page";
import { metadata } from "../layout";

const heading = () => screen.getByRole("heading", { level: 1 });
const password = () => screen.getByLabelText("Password") as HTMLInputElement;
const email = () => screen.getByLabelText("Email address") as HTMLInputElement;
const showPassword = () => screen.getByRole("checkbox", { name: "Show password" });
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const click = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const open = () => act(async () => render(<VerifyEmailPage />));

async function submit(value = "Password1") {
  await open();
  type(password(), value);
  // Browsers drop focus from what becomes disabled.
  (document.activeElement as HTMLElement).blur();
  await click("Confirm and sign in");
}

let replaceState: jest.SpyInstance;
beforeEach(() => {
  jest.resetAllMocks();
  params = new URLSearchParams({ token: TOKEN });
  mockCheck.mockResolvedValue({ status: "ready", email: ADDRESS });
  mockConfirm.mockResolvedValue({ status: "confirmed", email: ADDRESS });
  mockSignIn.mockResolvedValue({ ok: true });
  mockSignOut.mockResolvedValue({ url: "/login" });
  replaceState = jest.spyOn(window.history, "replaceState").mockImplementation(() => {});
});
afterEach(() => replaceState.mockRestore());

it("has a title and is not indexed", () => {
  expect(metadata).toMatchObject({ title: "Confirm your email", robots: { index: false } });
});

describe("opening the link", () => {
  it("AC-2.4 checks the link and shows the address, without confirming", async () => {
    let finish!: (v: unknown) => void;
    mockCheck.mockReturnValue(new Promise((r) => (finish = r)));
    await open();
    expect(screen.getByRole("status")).toHaveTextContent("Checking your link...");
    await act(async () => finish({ status: "ready", email: ADDRESS }));
    expect(heading()).toHaveTextContent("Choose your password");
    expect(heading()).toHaveFocus();
    expect(screen.getByText(ADDRESS).parentElement).toHaveTextContent(
      `For ${ADDRESS}. This confirms your email address.`
    );
    expect(mockCheck.mock.calls).toEqual([[TOKEN]]);
    expect(mockConfirm).not.toHaveBeenCalled();
  });

  it("AC-2.8 the token leaves the address bar and the screen stays the same", async () => {
    const { rerender } = await open();
    expect(replaceState.mock.calls).toEqual([[null, "", window.location.pathname]]);
    params = new URLSearchParams();
    await act(async () => rerender(<VerifyEmailPage />));
    expect(heading()).toHaveTextContent("Choose your password");
    expect(mockCheck).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["no token", ""],
    ["an empty token", "token="],
  ])("AC-2.8 %s asks to open the link again", async (_name, query) => {
    params = new URLSearchParams(query);
    await open();
    expect(heading()).toHaveTextContent("Open the link from your email again");
    expect(heading()).toHaveFocus();
    expect(mockCheck).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Send a new link" })).toBeEnabled();
  });

  it.each([
    ["not reached", () => mockCheck.mockRejectedValueOnce(new Error("offline")), UNREACHABLE],
    ["failed", () => mockCheck.mockResolvedValueOnce({ status: "failed" }), FAILED],
  ])("%s: says so, and Try again repeats the check", async (_name, arrange, text) => {
    arrange();
    await open();
    expect(heading()).toHaveTextContent("We couldn't check your link");
    expect(heading()).toHaveFocus();
    expect(screen.getByText(text)).toBeInTheDocument();
    await click("Try again");
    expect(heading()).toHaveTextContent("Choose your password");
    expect(mockCheck.mock.calls).toEqual([[TOKEN], [TOKEN]]);
  });

  it("shows an account that is being deleted", async () => {
    mockCheck.mockResolvedValue({ status: "deleting" });
    await open();
    expect(heading()).toHaveTextContent("This account is being deleted");
    expect(screen.getByRole("link", { name: "Go to the home page" })).toHaveAttribute("href", "/");
  });
});

describe("choosing the password", () => {
  it("AC-2.2 the form suits password managers and can show the password", async () => {
    await open();
    expect(password()).toHaveAttribute("autocomplete", "new-password");
    expect(password()).toHaveAccessibleDescription(
      "Must be at least 8 characters with one uppercase letter and one number"
    );
    const username = document.querySelector("input[autocomplete=username]");
    expect(username).toHaveValue(ADDRESS);
    expect(username).toHaveAttribute("aria-hidden", "true");
    expect(password().type).toBe("password");
    fireEvent.click(showPassword());
    expect(password().type).toBe("text");
    await click("Confirm and sign in");
    expect(password().type).toBe("password");
  });

  it.each([
    ["", "Password is required"],
    ["Pass1", "Password must be at least 8 characters"],
    ["password1", "Password must contain at least one uppercase letter"],
    ["Passwords", "Password must contain at least one number"],
  ])("AC-2.2 %j shows the rule under the field and keeps the text", async (value, text) => {
    await submit(value);
    expect(password()).toHaveAccessibleDescription(text);
    expect(password()).toBeInvalid();
    expect(password()).toHaveFocus();
    expect(password()).toHaveValue(value);
    expect(mockConfirm).not.toHaveBeenCalled();
    type(password(), `${value}x`);
    expect(password()).toHaveAccessibleDescription(/^Must be/);
  });

  it("AC-2.8 a rule error from the server keeps the form usable", async () => {
    mockConfirm.mockResolvedValueOnce({ status: "password", error: "Password must contain at least one number" });
    await submit();
    expect(password()).toHaveAccessibleDescription("Password must contain at least one number");
    expect(password()).toHaveFocus();
    await click("Confirm and sign in");
    expect(mockRouter.replace).toHaveBeenCalledWith("/");
  });

  it("AC-2.2 AC-4.6 confirms with the password as typed, signs in and replaces this page with home", async () => {
    mockConfirm.mockResolvedValue({ status: "confirmed", email: "Stored@example.com" });
    await submit(" Password1 ");
    expect(mockConfirm.mock.calls).toEqual([[TOKEN, " Password1 "]]);
    expect(mockSignIn.mock.calls).toEqual([
      ["credentials", { email: "Stored@example.com", password: " Password1 ", redirect: false, callbackUrl: "/" }],
    ]);
    expect(mockRouter.replace.mock.calls).toEqual([["/"]]);
    expect(mockRouter.refresh).toHaveBeenCalled();
    expect(mockSignOut).not.toHaveBeenCalled();
    // Busy until home opens.
    expect(screen.getByRole("button", { name: "Confirming..." })).toBeDisabled();
    expect(password()).toBeDisabled();
    expect(showPassword()).toBeDisabled();
  });

  it.each([
    ["an error", () => mockSignIn.mockResolvedValue({ error: "CredentialsSignin" })],
    ["no result", () => mockSignIn.mockResolvedValue(undefined)],
    ["an exception", () => mockSignIn.mockRejectedValue(new Error("offline"))],
    [
      "an exception, also from sign-out",
      () => {
        mockSignIn.mockRejectedValue(new Error("offline"));
        mockSignOut.mockRejectedValue(new Error("offline"));
      },
    ],
  ])("AC-2.2 sign-in with %s signs out and opens the login page", async (_name, arrange) => {
    arrange();
    await submit();
    expect(mockSignOut.mock.calls).toEqual([[{ redirect: false, callbackUrl: "/login" }]]);
    expect(mockRouter.replace.mock.calls).toEqual([["/login?verified=true"]]);
  });

  it.each([
    ["not reached", () => mockConfirm.mockRejectedValue(new Error("offline")), UNREACHABLE],
    ["failed", () => mockConfirm.mockResolvedValue({ status: "failed" }), FAILED],
  ])("%s: shows the text above the form, which keeps the password", async (_name, arrange, text) => {
    arrange();
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(password()).toHaveValue("Password1");
    expect(screen.getByRole("button", { name: "Confirm and sign in" })).toHaveFocus();
    expect(mockSignIn).not.toHaveBeenCalled();
  });

  it("AC-2.8 a link that stopped working gives the new-link form with the address", async () => {
    mockConfirm.mockResolvedValue({ status: "invalid" });
    await submit();
    expect(heading()).toHaveTextContent("This link is no longer valid");
    expect(heading()).toHaveFocus();
    expect(email()).toHaveValue(ADDRESS);
  });

  it("an account that is being deleted meanwhile is shown as such", async () => {
    mockConfirm.mockResolvedValue({ status: "deleting" });
    await submit();
    expect(heading()).toHaveTextContent("This account is being deleted");
  });
});

describe("AC-2.8 asking for a new link", () => {
  beforeEach(() => mockCheck.mockResolvedValue({ status: "invalid" }));

  it("links to sign-in and reset", async () => {
    await open();
    expect(heading()).toHaveTextContent("This link is no longer valid");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(screen.getByRole("link", { name: "Reset your password" })).toHaveAttribute("href", "/forgot-password");
  });

  it("an address that is not valid is a field error", async () => {
    await open();
    type(email(), "name");
    await click("Send a new link");
    expect(email()).toHaveAccessibleDescription("Please enter a valid email address");
    expect(email()).toHaveFocus();
    expect(mockResend).not.toHaveBeenCalled();
  });

  it.each([
    ["accepted", () => mockResend.mockResolvedValue({ success: true, message: "GENERIC" }), "GENERIC"],
    ["limited", () => mockResend.mockResolvedValue({ success: false, error: "LIMITED" }), "LIMITED"],
    ["not reached", () => mockResend.mockRejectedValue(new Error("offline")), UNREACHABLE],
  ])("%s: shows the reply and returns focus to the button", async (_name, arrange, text) => {
    arrange();
    await open();
    type(email(), ADDRESS);
    (document.activeElement as HTMLElement).blur();
    await click("Send a new link");
    expect(mockResend.mock.calls).toEqual([[ADDRESS]]);
    expect(screen.getByRole("status")).toHaveTextContent(text);
    expect(screen.getByRole("button", { name: "Send a new link" })).toHaveFocus();
  });
});
