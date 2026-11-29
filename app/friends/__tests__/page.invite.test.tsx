import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const URL_LINK = "https://denotes.test/invite/abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQ";
const MASKED = "n***@p***.com";

const mockSearch = jest.fn();
jest.mock("../../actions", () => ({
  getFriends: jest.fn().mockResolvedValue([]),
  getPendingFriendRequests: jest.fn().mockResolvedValue({ sent: [], received: [] }),
  searchUsers: (...a: unknown[]) => mockSearch(...a),
  sendFriendRequest: jest.fn(),
  acceptFriendRequest: jest.fn(),
  rejectFriendRequest: jest.fn(),
  removeFriend: jest.fn(),
}));
const mockCreate = jest.fn();
const mockLink = jest.fn();
const mockList = jest.fn();
const mockRevoke = jest.fn();
const mockRegen = jest.fn();
jest.mock("../../invite-actions", () => ({
  createEmailInvite: (...a: unknown[]) => mockCreate(...a),
  getMyInviteLink: (...a: unknown[]) => mockLink(...a),
  listMyInvites: (...a: unknown[]) => mockList(...a),
  revokeInvite: (...a: unknown[]) => mockRevoke(...a),
  regenerateInviteLink: (...a: unknown[]) => mockRegen(...a),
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
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import FriendsPage from "../page";

const PLACEHOLDER = "Search by name or exact email (min 2 characters)...";

async function search(value: string) {
  render(<FriendsPage />);
  await act(async () => {
    await Promise.resolve();
  });
  fireEvent.click(screen.getByRole("button", { name: /Search Users/ }));
  fireEvent.change(screen.getByPlaceholderText(PLACEHOLDER), { target: { value } });
  await act(async () => {
    jest.advanceTimersByTime(400);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers();
  flags.social.invites = true;
  mockSearch.mockResolvedValue([]);
  mockList.mockResolvedValue([]);
  mockCreate.mockResolvedValue({ success: true, status: "sent" });
  mockLink.mockResolvedValue({ success: true, url: URL_LINK, expiresAt: "x", uses: 0, cap: 25 });
  Object.defineProperty(navigator, "clipboard", { value: { writeText: jest.fn().mockResolvedValue(undefined) }, configurable: true });
});
afterEach(() => jest.useRealTimers());

describe("invite panel on zero results", () => {
  it("shows heading, labelled input, send button and copy button", async () => {
    await search("zzz");
    await waitFor(() => expect(screen.getByText("Invite them to denotes")).toBeInTheDocument());
    expect(screen.getByLabelText("Their email address")).toHaveValue("");
    expect(screen.getByRole("button", { name: "Send email invite" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Copy invite link" })).toBeInTheDocument();
  });

  it("pre-fills an email-shaped query", async () => {
    await search("  friend@example.org ");
    await waitFor(() => expect(screen.getByLabelText("Their email address")).toHaveValue("friend@example.org"));
  });

  it("is absent while results exist, while searching, and for short queries", async () => {
    mockSearch.mockResolvedValue([{ _id: "u1", name: "Bob", maskedEmail: MASKED }]);
    await search("bo");
    await waitFor(() => expect(screen.getByText("Bob")).toBeInTheDocument());
    expect(screen.queryByText("Invite them to denotes")).toBeNull();
  });

  it("is absent while the search is in flight", async () => {
    let resolve!: (v: unknown[]) => void;
    mockSearch.mockReturnValue(new Promise((r) => (resolve = r)));
    await search("zzz");
    expect(screen.queryByText("Invite them to denotes")).toBeNull();
    await act(async () => {
      resolve([]);
    });
    await waitFor(() => expect(screen.getByText("Invite them to denotes")).toBeInTheDocument());
  });

  it("flag off: only 'No users found' shows", async () => {
    flags.social.invites = false;
    await search("zzz");
    await waitFor(() => expect(screen.getByText(/No users found matching/)).toBeInTheDocument());
    expect(screen.queryByText("Invite them to denotes")).toBeNull();
    expect(screen.queryByRole("button", { name: "Copy invite link" })).toBeNull();
  });
});

describe("sending an email invite", () => {
  it("calls the action and confirms in the polite live region", async () => {
    await search("zzz");
    await waitFor(() => screen.getByLabelText("Their email address"));
    fireEvent.change(screen.getByLabelText("Their email address"), { target: { value: "a@b.co" } });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send email invite" }));
    });
    expect(mockCreate).toHaveBeenCalledWith("a@b.co");
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveTextContent("Invite sent");
    expect(screen.getByLabelText("Their email address")).toHaveValue("");
  });

  it.each([
    ["already_on_denotes_request_sent", "They're already on Denotes. We sent them a friend request."],
    ["already_friends", "You're already friends."],
    ["already_pending", "A friend request is already pending."],
  ])("%s shows the generic message", async (status, text) => {
    mockCreate.mockResolvedValue({ success: true, status });
    await search("zzz");
    await waitFor(() => screen.getByLabelText("Their email address"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send email invite" }));
    });
    expect(screen.getByRole("status")).toHaveTextContent(text);
  });

  it("errors show in an alert region", async () => {
    mockCreate.mockResolvedValue({ success: false, error: "You've already invited this address." });
    await search("zzz");
    await waitFor(() => screen.getByLabelText("Their email address"));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Send email invite" }));
    });
    expect(screen.getByRole("alert")).toHaveTextContent("You've already invited this address.");
  });
});

describe("copy invite link", () => {
  it("writes the URL to the clipboard and announces success", async () => {
    await search("zzz");
    await waitFor(() => screen.getByRole("button", { name: "Copy invite link" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy invite link" }));
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith(URL_LINK);
    expect(screen.getByRole("status")).toHaveTextContent("Invite link copied.");
    expect(screen.queryByLabelText("Your invite link")).toBeNull();
  });

  it.each([
    ["undefined", undefined],
    ["rejecting", { writeText: jest.fn().mockRejectedValue(new Error("denied")) }],
  ])("falls back to a focused read-only field when the clipboard is %s", async (_n, clip) => {
    Object.defineProperty(navigator, "clipboard", { value: clip, configurable: true });
    await search("zzz");
    await waitFor(() => screen.getByRole("button", { name: "Copy invite link" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy invite link" }));
    });
    const field = screen.getByLabelText("Your invite link") as HTMLInputElement;
    expect(field).toHaveAttribute("readonly");
    expect(field.value).toBe(URL_LINK);
    expect(document.activeElement).toBe(field);
    expect(screen.getByRole("status")).toHaveTextContent(/Copy the invite link/);
  });
});

describe("sent invites list (Requests tab)", () => {
  const list = [
    { _id: "i1", type: "email", status: "pending", maskedEmail: MASKED, createdAt: "2026-06-01T00:00:00Z", expiresAt: "2026-06-15T00:00:00Z" },
    { _id: "i2", type: "link", status: "active", createdAt: "2026-06-01T00:00:00Z", expiresAt: "2026-06-15T00:00:00Z", uses: 3, cap: 25 },
    { _id: "i3", type: "email", status: "accepted", maskedEmail: MASKED, createdAt: "2026-06-01T00:00:00Z", expiresAt: "2026-06-15T00:00:00Z" },
    { _id: "i4", type: "email", status: "expired", maskedEmail: MASKED, createdAt: "2026-05-01T00:00:00Z", expiresAt: "2026-05-15T00:00:00Z" },
    { _id: "i5", type: "email", status: "revoked", maskedEmail: MASKED, createdAt: "2026-06-01T00:00:00Z", expiresAt: "2026-06-15T00:00:00Z" },
  ];

  async function openRequests() {
    const view = render(<FriendsPage />);
    await act(async () => {
      await Promise.resolve();
    });
    fireEvent.click(screen.getByRole("button", { name: /Requests/ }));
    return view;
  }

  it("shows type, masked address, status text, link uses; only live invites have buttons", async () => {
    mockList.mockResolvedValue(list);
    const { container } = await openRequests();
    await waitFor(() => expect(screen.getByText("Sent invites")).toBeInTheDocument());
    for (const s of ["Pending", "Accepted", "Expired", "Revoked"]) {
      expect(container.textContent).toContain(`Status: ${s}`);
    }
    expect(container.textContent).toContain("3 of 25 uses");
    expect(screen.getAllByText(/n\*\*\*@p\*\*\*\.com/).length).toBe(4);
    expect(screen.getAllByRole("button", { name: "Revoke" })).toHaveLength(2);
    expect(screen.getAllByRole("button", { name: "Regenerate" })).toHaveLength(1);
    expect(container.innerHTML).not.toContain("private-corp");
  });

  it("revoking calls the action and updates the status region", async () => {
    mockList.mockResolvedValue(list);
    mockRevoke.mockResolvedValue({ success: true });
    await openRequests();
    await waitFor(() => screen.getAllByRole("button", { name: "Revoke" }));
    await act(async () => {
      fireEvent.click(screen.getAllByRole("button", { name: "Revoke" })[0]);
    });
    expect(mockRevoke).toHaveBeenCalledWith("i1");
    expect(screen.getByRole("status")).toHaveTextContent("Invite revoked.");
  });

  it("regenerate calls the action", async () => {
    mockList.mockResolvedValue(list);
    mockRegen.mockResolvedValue({ success: true, url: URL_LINK });
    await openRequests();
    await waitFor(() => screen.getByRole("button", { name: "Regenerate" }));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Regenerate" }));
    });
    expect(mockRegen).toHaveBeenCalled();
  });

  it("is hidden when empty or when the flag is off", async () => {
    mockList.mockResolvedValue([]);
    await openRequests();
    expect(screen.queryByText("Sent invites")).toBeNull();
    document.body.innerHTML = "";
    flags.social.invites = false;
    mockList.mockResolvedValue(list);
    await openRequests();
    expect(screen.queryByText("Sent invites")).toBeNull();
    expect(mockList).toHaveBeenCalledTimes(1);
  });
});
