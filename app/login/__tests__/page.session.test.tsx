import { fireEvent, render, screen, waitFor } from "@testing-library/react";

let mockStatus: "loading" | "authenticated" | "unauthenticated" = "unauthenticated";
const mockPush = jest.fn();
const mockReplace = jest.fn();
const mockRefresh = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace, refresh: mockRefresh }),
  useSearchParams: () => new URLSearchParams(),
}));
const mockSignIn = jest.fn();
jest.mock("next-auth/react", () => ({
  signIn: (...a: unknown[]) => mockSignIn(...a),
  useSession: () => ({ data: null, status: mockStatus }),
}));
jest.mock("../../actions", () => ({ registerUser: jest.fn(), resendVerificationEmail: jest.fn() }));
const mockRedeem = jest.fn();
jest.mock("../../invite-actions", () => ({
  redeemInviteAction: (...a: unknown[]) => mockRedeem(...a),
  stashInviteForOAuth: jest.fn(),
}));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import LoginPage from "../page";

beforeEach(() => {
  jest.clearAllMocks();
  mockStatus = "unauthenticated";
});

describe("login page session handling", () => {
  it("shows the loader and does not redirect while loading", () => {
    mockStatus = "loading";
    render(<LoginPage />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Email address/)).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("shows the loader and replaces to / when authenticated", async () => {
    mockStatus = "authenticated";
    render(<LoginPage />);
    expect(screen.getByRole("status")).toBeInTheDocument();
    expect(screen.queryByLabelText(/Email address/)).toBeNull();
    await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/"));
  });

  it("shows the form for unauthenticated users", () => {
    render(<LoginPage />);
    expect(screen.getByLabelText(/Email address/)).toBeInTheDocument();
    expect(screen.queryByRole("status")).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it("does not replace mid-submit when status flips to authenticated; push still follows", async () => {
    let finishSignIn!: (v: unknown) => void;
    mockSignIn.mockReturnValue(new Promise((r) => (finishSignIn = r)));
    const { rerender } = render(<LoginPage />);
    fireEvent.change(screen.getByLabelText(/Email address/), { target: { value: "a@b.co" } });
    fireEvent.change(screen.getByLabelText(/Password/), { target: { value: "Password1" } });
    fireEvent.submit(screen.getByLabelText(/Email address/).closest("form") as HTMLFormElement);
    await waitFor(() => expect(mockSignIn).toHaveBeenCalled());

    mockStatus = "authenticated";
    rerender(<LoginPage />);
    expect(screen.getByLabelText(/Email address/)).toBeInTheDocument(); // form stays mounted
    expect(screen.queryByRole("status")).toBeNull();
    expect(mockReplace).not.toHaveBeenCalled();

    finishSignIn({ error: null });
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith("/"));
    expect(mockReplace).not.toHaveBeenCalled();
  });
});
