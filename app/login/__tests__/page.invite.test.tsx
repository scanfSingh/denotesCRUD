import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const TOKEN = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ";

let params = new URLSearchParams();
const mockPush = jest.fn();
const mockRefresh = jest.fn();
const mockReplace = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, refresh: mockRefresh, replace: mockReplace }),
  useSearchParams: () => params,
}));
const mockSignIn = jest.fn();
jest.mock("next-auth/react", () => ({
  signIn: (...a: unknown[]) => mockSignIn(...a),
  useSession: () => ({ data: null, status: "unauthenticated" }),
}));
const mockRegister = jest.fn();
jest.mock("../../actions", () => ({
  registerUser: (...a: unknown[]) => mockRegister(...a),
  resendVerificationEmail: jest.fn(),
}));
const mockRedeem = jest.fn();
const mockStash = jest.fn();
jest.mock("../../invite-actions", () => ({
  redeemInviteAction: (...a: unknown[]) => mockRedeem(...a),
  stashInviteForOAuth: (...a: unknown[]) => mockStash(...a),
}));
const flags = { social: { invites: true } };
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    social: {
      get invites() {
        return flags.social.invites;
      },
    },
  },
}));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import LoginPage from "../page";

const BANNER = /You've been invited to denotes/;

function fill(email = "a@b.co", password = "Password1") {
  fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: email } });
  fireEvent.change(screen.getByLabelText(/Password/), { target: { value: password } });
}

function fillAddress(email: string) {
  fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: email } });
}

beforeEach(() => {
  jest.clearAllMocks();
  flags.social.invites = true;
  params = new URLSearchParams();
  mockSignIn.mockResolvedValue({ error: null });
  mockRedeem.mockResolvedValue({ success: true, outcome: "sent" });
  mockStash.mockResolvedValue({ success: true });
  mockRegister.mockResolvedValue({ success: true, emailSent: true });
});

describe("banner", () => {
  it("shows only when a well-formed invite param is present and the flag is on", () => {
    params = new URLSearchParams({ invite: TOKEN });
    render(<LoginPage />);
    expect(screen.getByText(BANNER)).toBeInTheDocument();
  });

  it("does not show without the param, for a malformed param, or with the flag off", () => {
    const { unmount } = render(<LoginPage />);
    expect(screen.queryByText(BANNER)).toBeNull();
    unmount();
    params = new URLSearchParams({ invite: "bad token<script>" });
    const second = render(<LoginPage />);
    expect(screen.queryByText(BANNER)).toBeNull();
    second.unmount();
    params = new URLSearchParams({ invite: TOKEN });
    flags.social.invites = false;
    render(<LoginPage />);
    expect(screen.queryByText(BANNER)).toBeNull();
  });

  it("the banner never contains the token", () => {
    params = new URLSearchParams({ invite: TOKEN });
    const { container } = render(<LoginPage />);
    expect(container.textContent).not.toContain(TOKEN);
  });
});

describe("credentials login", () => {
  it("redeems once after a successful login", async () => {
    params = new URLSearchParams({ invite: TOKEN });
    render(<LoginPage />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/"));
    expect(mockRedeem).toHaveBeenCalledTimes(1);
    expect(mockRedeem).toHaveBeenCalledWith(TOKEN);
  });

  it("does not redeem when login fails", async () => {
    mockSignIn.mockResolvedValue({ error: "CredentialsSignin" });
    params = new URLSearchParams({ invite: TOKEN });
    render(<LoginPage />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(screen.getByText("Invalid email or password")).toBeInTheDocument());
    expect(mockRedeem).not.toHaveBeenCalled();
  });

  it("a throwing redeem never blocks login", async () => {
    mockRedeem.mockRejectedValue(new Error("boom"));
    params = new URLSearchParams({ invite: TOKEN });
    render(<LoginPage />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/"));
  });

  it("no invite param: redeem is never called", async () => {
    render(<LoginPage />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/"));
    expect(mockRedeem).not.toHaveBeenCalled();
  });

  it("malformed invite param is ignored", async () => {
    params = new URLSearchParams({ invite: "short" });
    render(<LoginPage />);
    fill();
    fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/"));
    expect(mockRedeem).not.toHaveBeenCalled();
  });
});

describe("registration", () => {
  it("AC-1.4 mode=signup preselects sign-up and registerUser receives the invite", async () => {
    params = new URLSearchParams({ invite: TOKEN, mode: "signup" });
    render(<LoginPage />);
    expect(screen.getByRole("button", { name: "Create account" })).toBeInTheDocument();
    expect(screen.getByText(BANNER)).toBeInTheDocument();
    fillAddress("new@b.co");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(mockRegister).toHaveBeenCalledTimes(1));
    expect((mockRegister.mock.calls[0][0] as FormData).get("invite")).toBe(TOKEN);
  });

  it("registerUser gets no invite field without a param", async () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "create a new account" }));
    fillAddress("new@b.co");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(mockRegister).toHaveBeenCalledTimes(1));
    expect((mockRegister.mock.calls[0][0] as FormData).get("invite")).toBeNull();
  });

  it("flag off: registration does not send the invite", async () => {
    flags.social.invites = false;
    params = new URLSearchParams({ invite: TOKEN, mode: "signup" });
    render(<LoginPage />);
    fillAddress("new@b.co");
    fireEvent.click(screen.getByRole("button", { name: "Create account" }));
    await waitFor(() => expect(mockRegister).toHaveBeenCalledTimes(1));
    expect((mockRegister.mock.calls[0][0] as FormData).get("invite")).toBeNull();
  });
});

describe("Google sign-in", () => {
  it("AC-1.4 stashes the invite from the create-account form too", async () => {
    params = new URLSearchParams({ invite: TOKEN, mode: "signup" });
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Sign up with Google" }));
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledWith("google", { callbackUrl: "/" }));
    expect(mockStash).toHaveBeenCalledWith(TOKEN);
  });

  it("AC-1.7 calls Google with the same arguments as before when there is no return address", async () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: "Sign in with Google" }));
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledTimes(1));
    expect(mockSignIn.mock.calls[0]).toEqual(["google", { callbackUrl: "/" }]);
  });

  it("stashes the invite before signIn('google')", async () => {
    params = new URLSearchParams({ invite: TOKEN });
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: /Sign in with Google/ }));
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledWith("google", { callbackUrl: "/" }));
    expect(mockStash).toHaveBeenCalledWith(TOKEN);
    expect(mockStash.mock.invocationCallOrder[0]).toBeLessThan(mockSignIn.mock.invocationCallOrder[0]);
  });

  it("proceeds even if stashing throws", async () => {
    mockStash.mockRejectedValue(new Error("x"));
    params = new URLSearchParams({ invite: TOKEN });
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: /Sign in with Google/ }));
    await waitFor(() => expect(mockSignIn).toHaveBeenCalledWith("google", { callbackUrl: "/" }));
  });

  it("does not stash without an invite", async () => {
    render(<LoginPage />);
    fireEvent.click(screen.getByRole("button", { name: /Sign in with Google/ }));
    await waitFor(() => expect(mockSignIn).toHaveBeenCalled());
    expect(mockStash).not.toHaveBeenCalled();
  });
});
