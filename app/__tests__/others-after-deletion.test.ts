/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
let mockSession: string;
jest.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: mockSession } }) }));
const mockMail = jest.fn();
jest.mock("@/lib/email", () => ({
  isEmailConfigured: () => true,
  sendFriendRequestEmail: async (...a: unknown[]) => mockMail(...a),
  sendTopicSharedEmail: async (...a: unknown[]) => mockMail(...a),
  sendTaskAssignedEmail: async (...a: unknown[]) => mockMail(...a),
  sendInviteEmail: async (...a: unknown[]) => mockMail(...a),
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
jest.mock("@/lib/rag/vectorStore", () => ({ resetVectorStore: jest.fn(), userNamespace: (id: string) => id }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/headers", () => ({ headers: async () => ({}), cookies: jest.fn() }));
let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: async () => ({ db: () => fake.db }) } }));

import { ObjectId } from "mongodb";
import { A, A_EMAIL, A_NAME, B, C, CARD_SLUG_A, ID, TOKEN_LINK_A, snapshot, twoUsers } from "@/lib/account/__testutils__/twoUsers";
import { continueDeletion } from "@/lib/account/deletion";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { getInviteLanding } from "@/lib/invites/landing";
import { hashToken } from "@/lib/invites/token";
import { getActiveReportCardBySlug } from "@/lib/reportCard/store";
import { createTask, getFriends, getPendingFriendRequests, getSharedTopics, getSharedTopicsByMe, getTasks, searchUsers, sendFriendRequest, shareTopics, updateTask } from "../actions";
import { createEmailInvite, listMyInvites, redeemInviteAction } from "../invite-actions";

const user = (hex: string) => fake.data.users.find((u) => String(u._id) === hex)!;
const shown = (value: unknown) => JSON.stringify(value);
const saved = process.env.INVITE_TOKEN_SECRET;

beforeEach(() => {
  mockMail.mockReset().mockResolvedValue(true);
  process.env.INVITE_TOKEN_SECRET = "test-only-invite-secret";
  mockSession = B;
  const seed = twoUsers();
  seed.reportCards[0].slug = CARD_SLUG_A;
  seed.invites.find((i) => String(i._id) === ID.linkByA)!.tokenHash = hashToken(TOKEN_LINK_A);
  fake = createFakeDb(seed, { strictIds: true });
});
afterAll(() => {
  if (saved === undefined) delete process.env.INVITE_TOKEN_SECRET;
  else process.env.INVITE_TOKEN_SECRET = saved;
});

it("before the deletion, everything below is visible", async () => {
  expect(shown(await getFriends())).toContain(A);
  expect(shown(await getSharedTopics())).toContain(A);
  expect(shown(await searchUsers(A_NAME))).toContain(A);
  expect(await getInviteLanding(TOKEN_LINK_A)).toMatchObject({ valid: true });
  expect(await getActiveReportCardBySlug(CARD_SLUG_A)).not.toBeNull();
});

describe("with only the mark set", () => {
  beforeEach(() => {
    user(A).deletingAt = new Date(0);
  });

  it("shows nothing of A to others", async () => {
    expect((await getFriends()).map((f) => f._id)).toEqual([C]);
    expect(await getSharedTopics()).toEqual([]);
    expect(await searchUsers(A_NAME)).toEqual([]);
    expect(await searchUsers(A_EMAIL)).toEqual([]);
    expect(await getInviteLanding(TOKEN_LINK_A)).toEqual({ valid: false });
    expect(await getActiveReportCardBySlug(CARD_SLUG_A)).toBeNull();
  });

  it("requests, shares and invites to A or from A's link change nothing and send nothing", async () => {
    fake.data.friendRequests = fake.data.friendRequests.filter((r) => String(r.from) !== A);
    const beforeC = snapshot(fake.data);
    mockSession = C;
    expect(await redeemInviteAction(TOKEN_LINK_A)).toMatchObject({ success: false });
    expect(await sendFriendRequest(A)).toEqual({ success: false, error: "User not found" });
    expect(await createEmailInvite(A_EMAIL)).toEqual({ success: false, error: "Something went wrong" });
    expect(snapshot(fake.data)).toEqual(beforeC);

    mockSession = B;
    fake.data.friendRequests[0].status = "accepted";
    const beforeB = snapshot(fake.data);
    expect(await shareTopics([ID.topicOfB], [A])).toEqual({ success: false, error: "Some users not found" });
    expect(snapshot(fake.data)).toEqual(beforeB);
    expect(mockMail).not.toHaveBeenCalled();
  });
});

describe("after the deletion", () => {
  beforeEach(async () => {
    user(A).deletingAt = new Date(0);
    expect(await continueDeletion(new ObjectId(A))).toBe("done");
  });

  it("B's pages load and do not show A", async () => {
    expect((await getFriends()).map((f) => f._id)).toEqual([C]);
    const pages = [await getPendingFriendRequests(), await getSharedTopics(), await getSharedTopicsByMe(), await searchUsers("alpha"), await listMyInvites()];
    expect(shown(pages)).not.toMatch(/alice|alpha/i);
    expect(shown(pages)).not.toContain(A);
    expect(await getSharedTopicsByMe()).toHaveLength(1);
  });

  it("B's invites to A show that the address was removed", async () => {
    const rows = Object.fromEntries((await listMyInvites()).map((i) => [i._id, i]));
    expect(rows[ID.inviteByBAccepted]).toMatchObject({ status: "accepted", maskedEmail: "Address removed" });
    expect(rows[ID.inviteByBPending]).toMatchObject({ status: "revoked", maskedEmail: "Address removed" });
    expect(rows[ID.linkByB]).toMatchObject({ status: "active", uses: 2 });
  });

  it("the task B gave to A stays with B, unassigned, and can be edited and assigned again", async () => {
    const task = (await getTasks()).find((t) => t._id === ID.taskByBForA)!;
    expect(task).toMatchObject({ isCreator: true, title: "ask Alice Alpha about it" });
    expect(task.assignedTo).toBeUndefined();
    expect(task.assignedToName).toBeUndefined();
    expect(shown((await getTasks()).filter((t) => t._id !== ID.taskByBForA))).not.toMatch(/alice|alpha/i);

    const fd = new FormData();
    for (const [k, v] of Object.entries({ title: "New title", description: "", assignedTo: C })) fd.set(k, v);
    expect(await updateTask(ID.taskByBForA, fd)).toMatchObject({ success: true });
    expect((await getTasks()).find((t) => t._id === ID.taskByBForA)).toMatchObject({ title: "New title", assignedTo: C });
    expect(await createTask(fd)).toMatchObject({ success: true });
  });

  it("A's link and card stay closed", async () => {
    expect(await getInviteLanding(TOKEN_LINK_A)).toEqual({ valid: false });
    expect(await getActiveReportCardBySlug(CARD_SLUG_A)).toBeNull();
  });
});
