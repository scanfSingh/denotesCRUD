import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const TOKEN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ";

let params = new URLSearchParams();
const mockPush = jest.fn();
const mockRouter = { push: mockPush, refresh: jest.fn(), replace: jest.fn() };
jest.mock("next/navigation", () => ({ useRouter: () => mockRouter, useSearchParams: () => params }));
const mockSignIn = jest.fn();
jest.mock("next-auth/react", () => ({
  signIn: (...a: unknown[]) => mockSignIn(...a),
  useSession: () => ({ data: null, status: "unauthenticated" }),
}));
const mockRegister = jest.fn();
const mockResend = jest.fn();
jest.mock("../../actions", () => ({
  registerUser: (...a: unknown[]) => mockRegister(...a),
  resendVerificationEmail: (...a: unknown[]) => mockResend(...a),
}));
jest.mock("../../invite-actions", () => ({
  redeemInviteAction: jest.fn().mockResolvedValue({ success: true }),
  stashInviteForOAuth: jest.fn(),
}));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import LoginPage from "../page";

const ADDRESS = "name@example.com";
const LIMITED = "Too many requests. Please try again later.";
const UNREACHABLE = "Couldn't reach the server. Check your connection and try again.";

const field = (label: RegExp) => screen.getByLabelText(label) as HTMLInputElement;
const email = () => field(/Email address/);
const password = () => field(/Password/);
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const click = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const heading = () => screen.getByRole("heading", { level: 1 });

function fill() {
  type(email(), ADDRESS);
  type(password(), "Password1");
}
async function signUp() {
  const utils = render(<LoginPage />);
  type(field(/Full Name/), "Sam");
  type(email(), ADDRESS);
  await click("Create account");
  return utils;
}

let replaceState: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  params = new URLSearchParams({ mode: "signup" });
  mockRegister.mockResolvedValue({ success: true, emailSent: true });
  mockSignIn.mockResolvedValue({ error: null });
  replaceState = jest.spyOn(window.history, "replaceState").mockImplementation(() => {});
});
afterEach(() => replaceState.mockRestore());

describe("after an accepted sign-up", () => {
  it("AC-2.1 only the name and address were sent", async () => {
    await signUp();
    expect(Object.fromEntries(mockRegister.mock.calls[0][0])).toEqual({ name: "Sam", email: ADDRESS });
  });

  it.each([
    [true, "Check your inbox"],
    [false, "We couldn't send your email"],
  ])("AC-3.1 the inbox screen replaces the form (sent: %s)", async (emailSent, text) => {
    params = new URLSearchParams({ mode: "signup", invite: TOKEN });
    mockRegister.mockResolvedValue({ success: true, emailSent });
    await signUp();
    expect(heading()).toHaveTextContent(text);
    expect(heading()).toHaveFocus();
    expect(screen.getByText(ADDRESS)).toBeInTheDocument();
    expect(document.querySelector("form")).toBeNull();
    expect(screen.queryByRole("note")).toBeNull();
  });

  it("AC-3.11 the address is not put in the URL, and the mode stays for a reload", async () => {
    await signUp();
    expect(mockPush).not.toHaveBeenCalled();
    expect(JSON.stringify(replaceState.mock.calls)).not.toMatch(/example/);
    // mode=signup was in the URL and nothing removed it.
    expect(replaceState).not.toHaveBeenCalled();
  });

  it("AC-3.11 Use a different email keeps the name and address", async () => {
    await signUp();
    await click("Use a different email");
    expect(heading()).toHaveTextContent("Create a new account");
    expect(field(/Full Name/).value).toBe("Sam");
    expect(email().value).toBe(ADDRESS);
    expect(email()).toHaveFocus();
  });

  it("AC-1.5 AC-3.1 Sign in keeps the address and the return address, and drops the mode", async () => {
    params = new URLSearchParams({ mode: "signup", next: "/mock-interview" });
    const { rerender } = await signUp();
    await click("Sign in");
    expect(heading()).toHaveTextContent("Sign in to your account");
    expect(email().value).toBe(ADDRESS);
    expect(password().value).toBe("");
    expect(password()).toHaveFocus();
    expect(replaceState.mock.calls).toEqual([[null, "", "/login?next=%2Fmock-interview"]]);

    params = new URLSearchParams({ next: "/mock-interview" });
    rerender(<LoginPage />);
    expect(email().value).toBe(ADDRESS);
    type(password(), "Password1");
    await click("Sign in");
    expect(mockPush).toHaveBeenCalledWith("/mock-interview");
  });

  it("AC-1.3 following a /login link leaves the inbox for an empty sign-in form", async () => {
    const { rerender } = await signUp();
    params = new URLSearchParams();
    rerender(<LoginPage />);
    expect(heading()).toHaveTextContent("Sign in to your account");
    expect(email().value).toBe("");
  });
});

describe("while a sign-up runs", () => {
  it("disables every button, and ignores a reply that comes after the user left the form", async () => {
    let finish!: (v: unknown) => void;
    mockRegister.mockReturnValue(new Promise((r) => (finish = r)));
    const { rerender } = await signUp();
    expect(screen.getByRole("button", { name: "Please wait..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "sign in" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sign up with Google" })).toBeDisabled();

    params = new URLSearchParams();
    rerender(<LoginPage />);
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    await act(async () => finish({ success: true, emailSent: true }));
    expect(heading()).toHaveTextContent("Sign in to your account");
  });
});

describe("refused and failed calls", () => {
  it.each([
    ["limited", LIMITED],
    ["a server error", "Something went wrong and we couldn't sign you up. Please try again."],
  ])("AC-3.7 %s keeps the form and the typed values", async (_name, error) => {
    mockRegister.mockResolvedValue({ success: false, error });
    await signUp();
    expect(screen.getByRole("alert")).toHaveTextContent(error);
    expect([field(/Full Name/).value, email().value]).toEqual(["Sam", ADDRESS]);
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Create account" })).toHaveFocus();
  });

  it("AC-3.7 a rejected sign-up call enables the button again and keeps the values", async () => {
    mockRegister.mockRejectedValue(new Error("offline"));
    await signUp();
    expect(screen.getByRole("alert")).toHaveTextContent(UNREACHABLE);
    expect(screen.getByRole("button", { name: "Create account" })).toBeEnabled();
    expect([field(/Full Name/).value, email().value]).toEqual(["Sam", ADDRESS]);
  });

  it.each([
    ["rejects", () => mockSignIn.mockRejectedValue(new Error("offline"))],
    ["resolves to nothing", () => mockSignIn.mockResolvedValue(undefined)],
  ])("AC-3.7 a sign-in call that %s is never a success", async (_name, arrange) => {
    arrange();
    params = new URLSearchParams();
    render(<LoginPage />);
    fill();
    await click("Sign in");
    expect(screen.getByRole("alert")).toHaveTextContent(UNREACHABLE);
    expect(mockPush).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
    expect([email().value, password().value]).toEqual([ADDRESS, "Password1"]);
  });
});

describe("Google", () => {
  it("disables the other buttons while it connects, and recovers when the page comes back from history", async () => {
    mockSignIn.mockReturnValue(new Promise(() => {}));
    params = new URLSearchParams();
    render(<LoginPage />);
    await click("Sign in with Google");
    expect(screen.getByRole("button", { name: "Connecting..." })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "create a new account" })).toBeDisabled();
    act(() => {
      window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    });
    expect(screen.getByRole("button", { name: "Sign in with Google" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled();
  });
});

describe("field errors", () => {
  it("on sign-up is linked to its field beside the hint, and takes focus", async () => {
    render(<LoginPage />);
    await click("Create account");
    await waitFor(() => expect(email()).toHaveFocus());
    expect(email()).toBeInvalid();
    expect(email()).toHaveAccessibleDescription(/^Email is required We'll email you a link\./);
    type(email(), ADDRESS);
    expect(email()).not.toHaveAttribute("aria-invalid", "true");
    expect(mockRegister).not.toHaveBeenCalled();
  });

  it("on sign-in are linked to their fields, and focus moves to the first one", async () => {
    params = new URLSearchParams();
    render(<LoginPage />);
    await click("Sign in");
    await waitFor(() => expect(email()).toHaveFocus());
    expect(email()).toHaveAccessibleDescription("Email is required Type your address exactly as you signed up");
    expect(password()).toBeInvalid();
    type(email(), ADDRESS);
    await click("Sign in");
    expect(password()).toHaveFocus();
    expect(password()).toHaveAccessibleDescription("Password is required");
    expect(mockSignIn).not.toHaveBeenCalled();
  });
});
