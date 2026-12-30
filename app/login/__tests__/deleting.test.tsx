import { fireEvent, render, screen } from "@testing-library/react";

let params = new URLSearchParams();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), refresh: jest.fn() }),
  useSearchParams: () => params,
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

const MESSAGE =
  "This account is still being deleted. You can't sign in with this address yet. Try again later.";

beforeEach(() => {
  jest.clearAllMocks();
  params = new URLSearchParams();
});

it("shows the message for ?error=account-deleting", () => {
  params = new URLSearchParams("error=account-deleting");
  render(<LoginPage />);
  expect(screen.getByRole("alert")).toHaveTextContent(MESSAGE);
  expect(screen.queryByRole("button", { name: "Send a new link" })).toBeNull();
});

it("shows the message for the password sign-in code", async () => {
  mockSignIn.mockResolvedValue({ error: "CredentialsSignin", code: "account_deleting" });
  render(<LoginPage />);
  fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: "a@b.co" } });
  fireEvent.change(screen.getByLabelText(/Password/), { target: { value: "Password1" } });
  fireEvent.submit(screen.getByLabelText(/Email address/).closest("form") as HTMLFormElement);
  expect(await screen.findByRole("alert")).toHaveTextContent(MESSAGE);
});
