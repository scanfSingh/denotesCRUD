jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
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
const mockRedeem = jest.fn();
jest.mock("../../invite-actions", () => ({ redeemInviteAction: (...a: unknown[]) => mockRedeem(...a) }));

let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => fake.db }) },
}));

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import InvitePage, { generateMetadata } from "../[token]/page";
import { generateEmailToken, hashToken } from "@/lib/invites/token";

const INVITER = new ObjectId();
const NOW = Date.now();
const GENERIC = "This invite link isn't valid anymore";
const good = generateEmailToken();

const doc = (token: string, over: Record<string, unknown> = {}) => ({
  _id: new ObjectId(), inviterId: INVITER, type: "link", status: "active", tokenHash: hashToken(token),
  createdAt: new Date(NOW), expiresAt: new Date(NOW + 86400000), uses: 0, cap: 25, redeemedBy: [], ...over,
});

async function renderPage(token: string) {
  const ui = await InvitePage({ params: Promise.resolve({ token }) });
  return render(ui);
}

beforeEach(() => {
  jest.clearAllMocks();
  flags.social.invites = true;
  mockAuth.mockResolvedValue(null);
  fake = createFakeDb({
    users: [{ _id: INVITER, name: "Alice Smith", email: "alice.private@secret-corp.com" }],
    invites: [doc(good)],
  });
});

describe("signed out", () => {
  it("valid token shows the inviter and signup/sign-in links carrying the token", async () => {
    const { container } = await renderPage(good);
    expect(screen.getByText("Alice Smith invited you to denotes")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Create account" })).toHaveAttribute("href", `/login?invite=${good}&mode=signup`);
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", `/login?invite=${good}`);
    expect(container.innerHTML).not.toContain("@");
  });

  it("masks an inviter whose stored name is an email", async () => {
    fake.data.users[0].name = "alice.private@secret-corp.com";
    const { container } = await renderPage(good);
    expect(container.innerHTML).not.toContain("alice.private");
    expect(container.innerHTML).not.toContain("secret-corp");
    expect(screen.getByRole("heading").textContent).toMatch(/invited you to denotes/);
  });

  it("every unusable token renders byte-identical markup", async () => {
    const mk = (over: Record<string, unknown>) => {
      const t = generateEmailToken();
      fake.data.invites.push(doc(t, over));
      return t;
    };
    const tokens = [
      "short",
      "x".repeat(10000),
      generateEmailToken(),
      mk({ status: "revoked" }),
      mk({ status: "accepted", type: "email" }),
      mk({ expiresAt: new Date(NOW - 1000) }),
      mk({ uses: 25 }),
    ];
    const htmls: string[] = [];
    for (const t of tokens) {
      const { container, unmount } = await renderPage(t);
      htmls.push(container.innerHTML);
      expect(container.textContent).toContain(GENERIC);
      unmount();
    }
    expect(new Set(htmls).size).toBe(1);
    expect(htmls[0]).not.toContain("Alice");
    expect(htmls[0]).toContain('href="/login"');
  });

  it("flag off renders the same generic message for a valid token", async () => {
    flags.social.invites = false;
    const { container } = await renderPage(good);
    expect(container.textContent).toContain(GENERIC);
    expect(container.innerHTML).not.toContain("Alice");
  });

  it("metadata is noindex with no-referrer", async () => {
    const md = await generateMetadata();
    expect((md.robots as any).index).toBe(false);
    expect((md.robots as any).follow).toBe(false);
    expect(md.other).toEqual({ referrer: "no-referrer" });
  });
});

describe("signed in", () => {
  beforeEach(() => mockAuth.mockResolvedValue({ user: { id: "someone" } }));

  it("renders the button and performs no write on render", async () => {
    await renderPage(good);
    expect(screen.getByRole("button", { name: "Send friend request" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Create account" })).toBeNull();
    const writes = fake.ops.filter((o) => ["insertOne", "updateOne", "updateMany", "deleteOne"].includes(o.method));
    expect(writes).toHaveLength(0);
    expect(mockRedeem).not.toHaveBeenCalled();
  });

  it("clicking redeems once and confirms in a live region", async () => {
    mockRedeem.mockResolvedValue({ success: true, outcome: "sent" });
    await renderPage(good);
    fireEvent.click(screen.getByRole("button", { name: "Send friend request" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Friend request sent."));
    expect(mockRedeem).toHaveBeenCalledWith(good);
    expect(mockRedeem).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["self", "This is your own invite."],
    ["already_friends", "You're already friends."],
    ["already_pending", "A friend request is already pending."],
    ["already_redeemed", "You've already used this invite."],
  ])("%s shows a calm message", async (outcome, text) => {
    mockRedeem.mockResolvedValue({ success: true, outcome });
    await renderPage(good);
    fireEvent.click(screen.getByRole("button", { name: "Send friend request" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(text));
  });

  it("a failed redeem shows the generic message", async () => {
    mockRedeem.mockResolvedValue({ success: false, error: GENERIC });
    await renderPage(good);
    fireEvent.click(screen.getByRole("button", { name: "Send friend request" }));
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(GENERIC));
  });

  it("an invalid token for a signed-in user is the identical generic card", async () => {
    mockAuth.mockResolvedValue(null);
    const a = await renderPage("bad");
    const htmlSignedOut = a.container.innerHTML;
    a.unmount();
    mockAuth.mockResolvedValue({ user: { id: "someone" } });
    const b = await renderPage("bad");
    expect(b.container.innerHTML).toBe(htmlSignedOut);
  });
});
