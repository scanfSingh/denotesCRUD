import { act, fireEvent, render, screen } from "@testing-library/react";

const mockRequest = jest.fn();
jest.mock("../../actions", () => ({ requestPasswordReset: (...a: unknown[]) => mockRequest(...a) }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import ForgotPasswordPage from "../page";

const REPLY =
  "Request received. If this address has an account, we'll email a reset link. If nothing arrives in a few minutes, check spam or try again later.";
const LIMITED = "Too many requests. Please try again later.";
const HINT = "Type your address exactly as you signed up";
const email = () => screen.getByLabelText("Email address");
const button = () => screen.getByRole("button", { name: "Request Reset Link" });

async function submit(value: string) {
  render(<ForgotPasswordPage />);
  fireEvent.change(email(), { target: { value } });
  await act(async () => {
    fireEvent.click(button());
  });
}

beforeEach(() => jest.resetAllMocks());

it("AC-3.9 the field carries the spelling hint", () => {
  render(<ForgotPasswordPage />);
  expect(email()).toHaveAccessibleDescription(HINT);
  expect(screen.getByText("Enter your email address to ask for a reset link")).toBeInTheDocument();
});

it("AC-3.1 shows the one reply with nothing added, and keeps the address as typed", async () => {
  let finish!: (v: unknown) => void;
  mockRequest.mockReturnValue(new Promise((r) => (finish = r)));
  await submit("Name@Example.com");
  expect(screen.getByRole("button", { name: "Please wait..." })).toBeDisabled();
  await act(async () => finish({ success: true, message: REPLY }));
  expect(screen.getByRole("status").textContent).toBe(REPLY);
  expect(mockRequest.mock.calls).toEqual([["Name@Example.com"]]);
  expect(email()).toHaveValue("Name@Example.com");
  expect(button()).toHaveFocus();
});

it.each([
  ["limited", () => mockRequest.mockResolvedValue({ success: false, error: LIMITED }), LIMITED],
  [
    "failed",
    () => mockRequest.mockResolvedValue({ success: false, error: "" }),
    "Something went wrong. Please try again.",
  ],
  [
    "not reached",
    () => mockRequest.mockRejectedValue(new Error("offline")),
    "Couldn't reach the server. Check your connection and try again.",
  ],
])("%s: shows the text, keeps the address and can be sent again", async (_name, arrange, text) => {
  arrange();
  await submit("a@b.co");
  expect(screen.getByRole("alert")).toHaveTextContent(text);
  expect(email()).toHaveValue("a@b.co");
  expect(button()).toHaveFocus();
});

it.each([
  ["", "Email is required"],
  ["name", "Please enter a valid email address"],
])("%j is a field error beside the hint", async (value, text) => {
  await submit(value);
  expect(email()).toHaveAccessibleDescription(`${text} ${HINT}`);
  expect(email()).toBeInvalid();
  expect(email()).toHaveFocus();
  expect(mockRequest).not.toHaveBeenCalled();
});
