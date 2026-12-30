import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { renderToString } from "react-dom/server";

import { PrivacyLinkProvider } from "@/app/components/PrivacyLink";
const TOKEN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ";

let params = new URLSearchParams();
let mockStatus: "authenticated" | "unauthenticated" = "unauthenticated";
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRouter = { push: mockPush, refresh: jest.fn(), replace: mockReplace };
jest.mock("next/navigation", () => ({
  useRouter: () => mockRouter,
  useSearchParams: () => params,
}));
const mockSignIn = jest.fn();
jest.mock("next-auth/react", () => ({
  signIn: (...a: unknown[]) => mockSignIn(...a),
  useSession: () => ({ data: null, status: mockStatus }),
}));
jest.mock("../../actions", () => ({ registerUser: jest.fn(), resendVerificationEmail: jest.fn() }));
jest.mock("../../invite-actions", () => ({ redeemInviteAction: jest.fn(), stashInviteForOAuth: jest.fn() }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import LoginPage from "../page";

const SIGN_IN = "Sign in to your account";
const SIGN_UP = "Create a new account";
const heading = () => screen.getByRole("heading", { level: 1 }).textContent;
const email = () => screen.getByLabelText(/Email address/) as HTMLInputElement;
const password = () => screen.getByLabelText(/Password/) as HTMLInputElement;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });

let replaceState: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  params = new URLSearchParams();
  mockStatus = "unauthenticated";
  mockSignIn.mockResolvedValue({ error: null });
  replaceState = jest.spyOn(window.history, "replaceState").mockImplementation(() => {});
});
afterEach(() => replaceState.mockRestore());

/** The query of the last history entry the page wrote. */
const lastQuery = () => {
  const [state, , href] = replaceState.mock.calls.at(-1) as [unknown, string, string];
  expect(state).toBeNull();
  const url = new URL(href, "http://localhost");
  expect(url.pathname).toBe("/login");
  return Object.fromEntries(url.searchParams);
};

describe("first form", () => {
  it("AC-1.3 shows the create-account form first", () => {
    params = new URLSearchParams({ mode: "signup" });
    // Server markup runs no effects, so it proves which form comes first.
    const html = renderToString(<LoginPage />);
    expect(html).toContain(SIGN_UP);
    expect(html).not.toContain(SIGN_IN);
    render(<LoginPage />);
    expect(heading()).toBe(SIGN_UP);
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign up with Google" })).toBeInTheDocument();
  });

  it.each([
    ["no mode", ""],
    ["an empty mode", "mode="],
    ["an unknown mode", "mode=other"],
  ])("AC-1.2 shows sign-in for %s", (_name, query) => {
    params = new URLSearchParams(query);
    render(<LoginPage />);
    expect(heading()).toBe(SIGN_IN);
  });

  it("AC-1.4 a malformed invite is ignored and the requested form still opens", () => {
    params = new URLSearchParams({ mode: "signup", invite: "short" });
    render(<LoginPage />);
    expect(heading()).toBe(SIGN_UP);
    expect(screen.queryByRole("note")).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("switching", () => {
  it("AC-1.3 one click switches each way and updates only the mode in the URL", () => {
    params = new URLSearchParams({ invite: TOKEN, next: "/mock-interview" });
    const { rerender } = render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "create a new account" }));
    expect(heading()).toBe(SIGN_UP);
    expect(lastQuery()).toEqual({ invite: TOKEN, next: "/mock-interview", mode: "signup" });

    params = new URLSearchParams({ invite: TOKEN, next: "/mock-interview", mode: "signup" });
    rerender(<LoginPage />);
    type(email(), "a@b.co");
    fireEvent.click(screen.getByRole("button", { name: "sign in" }));
    expect(heading()).toBe(SIGN_IN);
    expect(email().value).toBe("");
    expect(lastQuery()).toEqual({ invite: TOKEN, next: "/mock-interview" });
    expect(screen.getByRole("note")).toBeInTheDocument();
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("AC-1.3 the URL catching up with a switch keeps what was typed since", () => {
    const { rerender } = render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "create a new account" }));
    type(email(), "a@b.co");
    params = new URLSearchParams({ mode: "signup" });
    rerender(<LoginPage />);
    expect(heading()).toBe(SIGN_UP);
    expect(email().value).toBe("a@b.co");
  });

  it.each([
    ["verified", "true", /^Your account is ready\. Sign in with your password\.$/],
    ["error", "invalid-token", /already been used/],
  ])("AC-1.3 switching drops the %s message and its parameter", (key, value, text) => {
    params = new URLSearchParams({ [key]: value });
    const { rerender } = render(<LoginPage />);
    expect(screen.getByText(text)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "create a new account" }));
    expect(screen.queryByText(text)).toBeNull();
    expect(lastQuery()).toEqual({ mode: "signup" });
    params = new URLSearchParams({ mode: "signup" });
    rerender(<LoginPage />);
    expect(screen.queryByText(text)).toBeNull();
  });

  it("AC-1.3 following a /login link shows sign-in with empty fields", () => {
    params = new URLSearchParams({ mode: "signup" });
    const { rerender } = render(<LoginPage />);
    type(email(), "a@b.co");
    type(email(), "a@b");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    expect(screen.getByText("Please enter a valid email address")).toBeInTheDocument();

    params = new URLSearchParams();
    rerender(<LoginPage />);
    expect(heading()).toBe(SIGN_IN);
    expect(email().value).toBe("");
    expect(password().value).toBe("");
    expect(screen.queryByText("Please enter a valid email address")).toBeNull();
    expect(replaceState).not.toHaveBeenCalled();
  });
});

it("AC-2.1 the sign-up form has no password field and says when the password is chosen", () => {
  params = new URLSearchParams({ mode: "signup" });
  render(<LoginPage />);
  expect(document.querySelector("input[type=password]")).toBeNull();
  expect(email()).toHaveAccessibleDescription(
    "We'll email you a link. Open it to confirm your address and choose a password."
  );
  expect(screen.getByLabelText(/Full Name/)).toHaveAttribute("autocomplete", "name");
});

it("AC-3.9 the sign-in form asks for the address exactly as it was signed up", () => {
  render(<LoginPage />);
  expect(email()).toHaveAccessibleDescription("Type your address exactly as you signed up");
});

it("AC-3.8 sign-in sends any address and password that are not empty", async () => {
  render(<LoginPage />);
  type(email(), "Name@localhost");
  type(password(), "x");
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  });
  expect(mockSignIn).toHaveBeenCalledWith(
    "credentials",
    expect.objectContaining({ email: "Name@localhost", password: "x" })
  );
});

it("the expired-link message takes focus and offers a new link once an address is typed", () => {
  params = new URLSearchParams({ error: "token-expired" });
  render(<LoginPage />);
  expect(document.activeElement).toHaveTextContent("Verification link has expired. Please request a new one.");
  type(email(), "a@b.co");
  expect(screen.getByRole("button", { name: "Send a new link" })).toBeInTheDocument();
});

describe("return address", () => {
  const signIn = () => {
    type(email(), "a@b.co");
    type(password(), "Password1");
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  };

  it("AC-1.5 is used after password sign-in", async () => {
    params = new URLSearchParams({ next: "/mock-interview" });
    render(<LoginPage />);
    signIn();
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/mock-interview"));
    expect(mockSignIn).toHaveBeenCalledWith("credentials", {
      email: "a@b.co",
      password: "Password1",
      redirect: false,
      callbackUrl: "/mock-interview",
    });
  });

  it("AC-1.5 is used for Google, also after switching forms", async () => {
    params = new URLSearchParams({ next: "/mock-interview", mode: "signup" });
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "sign in" }));
    expect(lastQuery()).toEqual({ next: "/mock-interview" });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
    });
    expect(mockSignIn.mock.calls).toEqual([["google", { callbackUrl: "/mock-interview" }]]);
  });

  it("AC-1.5 is used when a signed-in user opens the page", async () => {
    mockStatus = "authenticated";
    params = new URLSearchParams({ next: "/mock-interview" });
    render(<LoginPage />);
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/mock-interview"));
  });

  it("AC-1.6 an address that is not accepted leads to / everywhere", async () => {
    params = new URLSearchParams({ next: "https://example.com/" });
    const { rerender } = render(<LoginPage />);
    await act(async () => signIn());
    expect(mockPush).toHaveBeenCalledWith("/");
    mockStatus = "authenticated";
    rerender(<LoginPage />);
    expect(mockReplace.mock.calls.every(([to]) => to === "/")).toBe(true);
  });
});

describe("privacy link", () => {
  const page = () =>
    render(<PrivacyLinkProvider published><LoginPage /></PrivacyLinkProvider>);

  it("shows under sign-up", () => {
    params = new URLSearchParams({ mode: "signup" });
    page();
    expect(screen.getByRole("link", { name: "How denotes handles your data (opens in a new tab)" })).toHaveAttribute("href", "/privacy");
  });

  it("does not show on sign-in", () => {
    params = new URLSearchParams();
    page();
    expect(screen.queryByRole("link", { name: "How denotes handles your data (opens in a new tab)" })).toBeNull();
  });
});
