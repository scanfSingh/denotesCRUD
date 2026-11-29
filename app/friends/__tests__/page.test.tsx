import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const SENT = "sentinel.user@secret-corp.com";
const MASKED = "s***@s***.com";

const mockGetFriends = jest.fn();
const mockGetPending = jest.fn();
const mockSearch = jest.fn();
const mockSend = jest.fn();
jest.mock("../../actions", () => ({
  getFriends: (...a: unknown[]) => mockGetFriends(...a),
  getPendingFriendRequests: (...a: unknown[]) => mockGetPending(...a),
  searchUsers: (...a: unknown[]) => mockSearch(...a),
  sendFriendRequest: (...a: unknown[]) => mockSend(...a),
  acceptFriendRequest: jest.fn(),
  rejectFriendRequest: jest.fn(),
  removeFriend: jest.fn(),
}));
jest.mock("../../invite-actions", () => ({
  createEmailInvite: jest.fn(),
  getMyInviteLink: jest.fn(),
  listMyInvites: jest.fn().mockResolvedValue([]),
  regenerateInviteLink: jest.fn(),
  revokeInvite: jest.fn(),
}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import FriendsPage from "../page";

beforeEach(() => {
  jest.clearAllMocks();
  mockGetFriends.mockResolvedValue([{ _id: "u1", name: "Alice", maskedEmail: MASKED, friendshipId: "f1" }]);
  mockGetPending.mockResolvedValue({
    sent: [{ _id: "r1", from: "me", fromName: "Me", to: "u2", toName: MASKED, status: "pending" }],
    received: [{ _id: "r2", from: "u3", fromName: MASKED, to: "me", toName: "Me", status: "pending" }],
  });
  mockSearch.mockResolvedValue([{ _id: "u9", name: "Bob", maskedEmail: MASKED }]);
  mockSend.mockResolvedValue({ success: true });
});

it("friends tab shows name and masked email only", async () => {
  const { container } = render(<FriendsPage />);
  await waitFor(() => expect(screen.getByText("Alice")).toBeInTheDocument());
  expect(screen.getByText(/s\*\*\*@s\*\*\*\.com/)).toBeInTheDocument();
  expect(container.querySelector(".sr-only")).not.toBeNull();
  expect(container.innerHTML).not.toContain(SENT);
});

it("requests tab renders sanitised names and never the raw email", async () => {
  const { container } = render(<FriendsPage />);
  await waitFor(() => expect(screen.getByText("Alice")).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button", { name: /Requests/ }));
  expect(screen.getAllByText(MASKED).length).toBeGreaterThan(0);
  expect(container.innerHTML).not.toContain("sentinel.user");
});

it("search results are masked and Send Request uses the user id", async () => {
  jest.useFakeTimers();
  try {
    const { container } = render(<FriendsPage />);
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: /Search|Add/i }));
    const input = screen.getByPlaceholderText("Search by name or exact email (min 2 characters)...");
    fireEvent.change(input, { target: { value: "bo" } });
    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    await waitFor(() => expect(screen.getByText("Bob")).toBeInTheDocument());
    expect(container.innerHTML).not.toContain(SENT);
    expect(container.innerHTML).toContain(MASKED);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send Request" }));
    });
    expect(mockSend).toHaveBeenCalledWith("u9");
  } finally {
    jest.useRealTimers();
  }
});
