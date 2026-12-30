import { act, fireEvent, render, screen } from "@testing-library/react";

const TOKEN = "b".repeat(64);
const UNREACHABLE = "Couldn't reach the server. Check your connection and try again.";
const FAILED = "Something went wrong. Please try again.";
const SHORT = "Password must be at least 6 characters long";

let params = new URLSearchParams();
const mockPush = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockPush }),
  useSearchParams: () => params,
}));
const mockCheck = jest.fn();
jest.mock("../../account-link-actions", () => ({ checkResetLink: (...a: unknown[]) => mockCheck(...a) }));
const mockReset = jest.fn();
jest.mock("../../actions", () => ({
  resetPassword: (...a: unknown[]) => mockReset(...a),
  resendVerificationEmail: jest.fn(),
}));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import ResetPasswordPage from "../page";

const heading = () => screen.getByRole("heading", { level: 1 });
const first = () => screen.getByLabelText("New Password");
const second = () => screen.getByLabelText("Confirm New Password");
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const click = (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const open = () => act(async () => render(<ResetPasswordPage />));

async function submit(password = "secret1", again = password) {
  await open();
  type(first(), password);
  type(second(), again);
  // Browsers drop focus from what becomes disabled.
  (document.activeElement as HTMLElement).blur();
  await click("Save password");
}

let replaceState: jest.SpyInstance;
beforeEach(() => {
  jest.resetAllMocks();
  params = new URLSearchParams({ token: TOKEN });
  mockCheck.mockResolvedValue({ status: "ready" });
  mockReset.mockResolvedValue({ success: true, message: "saved" });
  replaceState = jest.spyOn(window.history, "replaceState").mockImplementation(() => {});
});
afterEach(() => replaceState.mockRestore());

describe("AC-3.7 opening the link", () => {
  it("checks it first, then asks for the password without a token field", async () => {
    let finish!: (v: unknown) => void;
    mockCheck.mockReturnValue(new Promise((r) => (finish = r)));
    await open();
    expect(screen.getByRole("status")).toHaveTextContent("Checking your link...");
    await act(async () => finish({ status: "ready" }));
    expect(heading()).toHaveTextContent("Choose a new password");
    expect(heading()).toHaveFocus();
    expect(document.querySelectorAll("input")).toHaveLength(2);
    expect(first()).toHaveAccessibleDescription("Must be at least 6 characters");
    expect(mockCheck.mock.calls).toEqual([[TOKEN]]);
    expect(document.body).not.toHaveTextContent(TOKEN);
  });

  it("the token leaves the address bar and the screen stays the same", async () => {
    const { rerender } = await open();
    expect(replaceState.mock.calls).toEqual([[null, "", window.location.pathname]]);
    params = new URLSearchParams();
    await act(async () => rerender(<ResetPasswordPage />));
    expect(heading()).toHaveTextContent("Choose a new password");
    expect(mockCheck).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["an unusable link", `token=${TOKEN}`, "This link is no longer valid"],
    ["no token", "", "Open the link from your email again"],
  ])("%s offers a new link and sign-in", async (_name, query, text) => {
    params = new URLSearchParams(query);
    mockCheck.mockResolvedValue({ status: "invalid" });
    await open();
    expect(heading()).toHaveTextContent(text);
    expect(heading()).toHaveFocus();
    expect(screen.getByRole("link", { name: "Request a new link" })).toHaveAttribute("href", "/forgot-password");
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
  });

  it.each([
    ["not reached", () => mockCheck.mockRejectedValueOnce(new Error("offline")), UNREACHABLE],
    ["failed", () => mockCheck.mockResolvedValueOnce({ status: "failed" }), FAILED],
  ])("%s: says so, and Try again repeats the check", async (_name, arrange, text) => {
    arrange();
    await open();
    expect(heading()).toHaveTextContent("We couldn't check your link");
    expect(screen.getByText(text)).toBeInTheDocument();
    await click("Try again");
    expect(heading()).toHaveTextContent("Choose a new password");
  });
});

describe("saving the password", () => {
  it("AC-3.5 AC-3.7 sends it as typed and stays on the result with a sign-in link", async () => {
    await submit(" secret1 ");
    expect(mockReset.mock.calls).toEqual([[TOKEN, " secret1 "]]);
    expect(heading()).toHaveTextContent("Your password is saved");
    expect(heading()).toHaveFocus();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/login");
    expect(mockPush).not.toHaveBeenCalled();
  });

  it("is busy while it runs", async () => {
    mockReset.mockReturnValue(new Promise(() => {}));
    await submit();
    expect(screen.getByRole("button", { name: "Saving..." })).toBeDisabled();
    expect(first()).toBeDisabled();
  });

  it("AC-3.5 a short password is an error of the first field", async () => {
    await submit("abc");
    expect(first()).toHaveAccessibleDescription(SHORT);
    expect(first()).toHaveFocus();
    expect(mockReset).not.toHaveBeenCalled();
  });

  it("a mismatch is an error of the second field, and both keep their text", async () => {
    await submit("secret1", "secret2");
    expect(second()).toHaveAccessibleDescription("Passwords do not match");
    expect(second()).toHaveFocus();
    expect([first(), second()].map((el) => (el as HTMLInputElement).value)).toEqual(["secret1", "secret2"]);
    expect(mockReset).not.toHaveBeenCalled();
    type(first(), "secret2");
    expect(second()).toBeValid();
  });

  it("AC-3.5 a rule error from the server is shown under the first field", async () => {
    mockReset.mockResolvedValue({ success: false, reason: "password", error: SHORT });
    await submit();
    expect(first()).toHaveAccessibleDescription(SHORT);
    expect(first()).toHaveFocus();
  });

  it("AC-3.7 a link that stopped working is shown as such", async () => {
    mockReset.mockResolvedValue({ success: false, reason: "invalid", error: "x" });
    await submit();
    expect(heading()).toHaveTextContent("This link is no longer valid");
  });

  it.each([
    ["not reached", () => mockReset.mockRejectedValue(new Error("offline")), UNREACHABLE],
    ["failed", () => mockReset.mockResolvedValue({ success: false, reason: "failed", error: "x" }), FAILED],
  ])("%s: shows the text and keeps the form", async (_name, arrange, text) => {
    arrange();
    await submit();
    expect(screen.getByRole("alert")).toHaveTextContent(text);
    expect(first()).toHaveValue("secret1");
    expect(screen.getByRole("button", { name: "Save password" })).toHaveFocus();
  });
});
