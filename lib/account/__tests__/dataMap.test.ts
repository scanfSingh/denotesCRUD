/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));

import { createHash } from "crypto";
import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { hmacEmail } from "@/lib/invites/token";
import { maskEmail } from "@/lib/privacy/maskEmail";
import { A, A_EMAIL, A_NAME, A_TEXT, B, ID, exact, expectedChanges, ownedByA, snapshot, twoUsers } from "../__testutils__/twoUsers";
import { DATA_STEPS, isScoped, runStep, stepContext, type DataStep } from "../dataMap";

const saved = process.env.INVITE_TOKEN_SECRET;
beforeAll(() => {
  process.env.INVITE_TOKEN_SECRET = "test-only-invite-secret";
});
afterAll(() => {
  if (saved === undefined) delete process.env.INVITE_TOKEN_SECRET;
  else process.env.INVITE_TOKEN_SECRET = saved;
});

async function runAll(fake: ReturnType<typeof createFakeDb>, id: string, email: string | null) {
  const context = stepContext(fake.db, new ObjectId(id), email);
  for (const step of DATA_STEPS) await runStep(step, context);
}
const withoutUserA = (data: Record<string, any[]>) => ({ ...data, users: data.users.filter((u) => String(u._id) !== A) });

it("removes A's records and leaves every other record as it was, except the listed fields", async () => {
  const seed = twoUsers();
  const before = snapshot(withoutUserA(seed));
  const gone = ownedByA(withoutUserA(seed));
  expect(gone.length).toBeGreaterThan(25);
  const expected: Record<string, string> = { ...before, ...expectedChanges(seed) };
  for (const key of gone) delete expected[key];

  const fake = createFakeDb(seed, { strictIds: true });
  await runAll(fake, A, A_EMAIL);
  expect(snapshot(withoutUserA(fake.data))).toEqual(expected);

  await runAll(fake, A, A_EMAIL);
  expect(snapshot(withoutUserA(fake.data))).toEqual(expected);
});

it("leaves no value with A's id, name, address or text, apart from what B typed", async () => {
  const fake = createFakeDb(twoUsers(), { strictIds: true });
  await runAll(fake, A, A_EMAIL);
  const left = Object.values(withoutUserA(fake.data)).flat();
  const typedByB = left.find((d) => String(d._id) === ID.taskByBForA);
  expect(typedByB.title).toContain(A_NAME);
  const text = left.map((d) => exact(d === typedByB ? { ...d, title: "" } : d)).join("\n");
  const sha = createHash("sha256").update(A_EMAIL.toLowerCase()).digest("hex");
  for (const trace of [A, A_NAME, A_EMAIL, A_EMAIL.toLowerCase(), maskEmail(A_EMAIL), hmacEmail(A_EMAIL), sha, A_TEXT]) {
    expect(text).not.toContain(trace);
  }
});

it.each([["with an address", "nobody@example.com"], ["without one", null]])(
  "changes nothing for a user without data, %s",
  async (_n, email) => {
    const seed = twoUsers();
    const fake = createFakeDb(seed, { strictIds: true });
    await runAll(fake, "d".repeat(24), email);
    expect(snapshot(fake.data)).toEqual(snapshot(seed));
  }
);

it.each([undefined, null, "", "x", "undefined", A.slice(1), {}])("refuses the user id %p before any database call", async (id) => {
  const fake = createFakeDb(twoUsers(), { strictIds: true });
  expect(() => stepContext(fake.db, id as unknown as ObjectId, A_EMAIL)).toThrow("valid user id");
  expect(fake.ops).toEqual([]);
});

it("every step runs only a filter that is tied to the user", async () => {
  const fake = createFakeDb(twoUsers(), { strictIds: true });
  const context = stepContext(fake.db, new ObjectId(A), A_EMAIL);
  const other = stepContext(fake.db, new ObjectId(B), "bob@example.com");
  for (const step of DATA_STEPS) {
    const filter = await step.filter(context);
    expect(filter).not.toBeNull();
    expect(isScoped(filter!, context)).toBe(true);
    if (!("inviteeEmailHash" in filter!) && !("familyId" in filter!)) expect(isScoped(filter!, other)).toBe(false);
  }
});

it.each([
  ["empty", {}],
  ["undefined id", { userId: undefined }],
  ["null id", { userId: null }],
  ["another user", { userId: new ObjectId(B) }],
  ["negated id", { userId: { $ne: new ObjectId(A) } }],
  ["one open branch", { $or: [{ from: new ObjectId(A) }, { to: undefined }] }],
  ["no branch", { $or: [] }],
  ["no address hash", { type: "email", inviteeEmailHash: undefined }],
  ["no families", { familyId: { $in: [] } }],
  ["unknown family", { familyId: undefined }],
])("a step with a filter that could match others is refused: %s", async (_n, filter) => {
  const seed = twoUsers();
  const fake = createFakeDb(seed, { strictIds: true });
  const context = stepContext(fake.db, new ObjectId(A), A_EMAIL);
  const steps: DataStep[] = [
    { collection: "notes", action: "delete", filter: () => filter },
    { collection: "notes", action: "update", filter: () => filter, update: { $set: { x: 1 } } },
  ];
  for (const step of steps) await expect(runStep(step, context)).rejects.toThrow("not limited to the user");
  expect(fake.ops).toEqual([]);
  expect(snapshot(fake.data)).toEqual(snapshot(seed));
});

it("skips the invites found by address when there is no address or no secret", async () => {
  const fake = createFakeDb(twoUsers(), { strictIds: true });
  const byAddress = DATA_STEPS.filter((s) => s.collection === "invites").slice(-2);
  const run = async (email: string | null) =>
    Promise.all(byAddress.map((s) => runStep(s, stepContext(fake.db, new ObjectId(A), email))));
  expect(await run(null)).toEqual([0, 0]);
  const secrets = ["INVITE_TOKEN_SECRET", "AUTH_SECRET", "NEXTAUTH_SECRET"].map((k) => [k, process.env[k]] as const);
  for (const [k] of secrets) delete process.env[k];
  try {
    expect(await run(A_EMAIL)).toEqual([0, 0]);
  } finally {
    for (const [k, v] of secrets) if (v !== undefined) process.env[k] = v;
  }
  expect(fake.ops).toEqual([]);
});

it("keeps invites to the address while another open account uses it in another letter case", async () => {
  const pendingInvite = async (extra: Record<string, unknown>) => {
    const seed = twoUsers();
    seed.users.push({ _id: new ObjectId(), email: A_EMAIL.toUpperCase(), ...extra });
    const fake = createFakeDb(seed, { strictIds: true });
    await runAll(fake, A, A_EMAIL);
    return fake.data.invites.find((d: any) => String(d._id) === ID.inviteByBPending);
  };
  expect(await pendingInvite({})).toMatchObject({ status: "pending", inviteeEmailHash: hmacEmail(A_EMAIL) });
  expect(await pendingInvite({ deletingAt: new Date("2026-01-01T00:00:00Z") })).toMatchObject({ status: "revoked" });
});
