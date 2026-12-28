jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { createPendingFriendRequest, findRelation } from "../requests";

// Fixed ids with letters, so uppercasing changes them.
const A = new ObjectId("aaaaaaaaaaaaaaaaaaaaaaa1");
const B = new ObjectId("bbbbbbbbbbbbbbbbbbbbbbb2");
const upper = (id: ObjectId) => String(id).toUpperCase();

const users = () => [
  { _id: A, name: "Alice", email: "alice@example.com" },
  { _id: B, name: "Bob", email: "bob@example.com" },
];

it("self returns self without touching the db", async () => {
  const { db, ops } = createFakeDb();
  expect(await createPendingFriendRequest(db, String(A), String(A))).toEqual({ code: "self" });
  expect(ops).toHaveLength(0);
});

it.each([
  ["second", String(A), upper(A)],
  ["first", upper(A), String(A)],
])("case-variant self id as %s argument returns self without touching the db", async (_, from, to) => {
  const { db, ops } = createFakeDb({ users: users() });
  expect(await createPendingFriendRequest(db, from, to)).toEqual({ code: "self" });
  expect(ops).toHaveLength(0);
});

it("an uppercase recipient creates one request between the two users", async () => {
  const { db, data } = createFakeDb({ users: users() });
  expect((await createPendingFriendRequest(db, String(A), upper(B))).code).toBe("created");
  expect(data.friendRequests).toHaveLength(1);
  expect(String(data.friendRequests[0].from)).toBe(String(A));
  expect(String(data.friendRequests[0].to)).toBe(String(B));
});

it("an uppercase sender still sees their own request as pending_sent", async () => {
  const { db, data } = createFakeDb({
    users: users(),
    friendRequests: [{ _id: new ObjectId(), from: A, to: B, status: "pending" }],
  });
  expect((await createPendingFriendRequest(db, upper(A), String(B))).code).toBe("pending_sent");
  expect(data.friendRequests).toHaveLength(1);
});

it("unknown user returns user_not_found", async () => {
  const { db } = createFakeDb({ users: [users()[0]] });
  expect((await createPendingFriendRequest(db, String(A), String(B))).code).toBe("user_not_found");
});

it("creates a pending request with sanitised names and returns both users", async () => {
  const { db, data } = createFakeDb({ users: users() });
  const res = await createPendingFriendRequest(db, String(A), String(B));
  expect(res.code).toBe("created");
  expect(res.toUser?.email).toBe("bob@example.com");
  const doc = data.friendRequests[0];
  expect(doc).toMatchObject({ fromName: "Alice", toName: "Bob", status: "pending" });
  expect(String(doc.from)).toBe(String(A));
  expect(String(doc.to)).toBe(String(B));
});

it.each([
  ["accepted", "A->B", "already_friends"],
  ["accepted", "B->A", "already_friends"],
  ["pending", "A->B", "pending_sent"],
  ["pending", "B->A", "pending_received"],
] as const)("existing %s request %s maps to %s", async (status, dir, code) => {
  const [from, to] = dir === "A->B" ? [A, B] : [B, A];
  const { db, data } = createFakeDb({ users: users(), friendRequests: [{ _id: new ObjectId(), from, to, status }] });
  expect((await createPendingFriendRequest(db, String(A), String(B))).code).toBe(code);
  expect(data.friendRequests).toHaveLength(1);
});

it("rejected requests do not block a new one", async () => {
  const { db, data } = createFakeDb({
    users: users(),
    friendRequests: [{ _id: new ObjectId(), from: A, to: B, status: "rejected" }],
  });
  expect((await createPendingFriendRequest(db, String(A), String(B))).code).toBe("created");
  expect(data.friendRequests).toHaveLength(2);
});

it("findRelation reports direction from the caller's point of view", async () => {
  const { db } = createFakeDb({ friendRequests: [{ _id: new ObjectId(), from: B, to: A, status: "pending" }] });
  expect(await findRelation(db, String(A), String(B))).toBe("pending_received");
  expect(await findRelation(db, String(B), String(A))).toBe("pending_sent");
  expect(await findRelation(db, String(A), String(new ObjectId()))).toBeNull();
});
