/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("next-auth", () => {
  class CredentialsSignin extends Error {
    code = "credentials";
  }
  return { __esModule: true, default: () => ({ auth: jest.fn() }), CredentialsSignin };
});
jest.mock("next-auth/providers/credentials", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("next-auth/providers/google", () => ({ __esModule: true, default: (o: unknown) => o }));
const mockCompare = jest.fn();
jest.mock("bcryptjs", () => ({ __esModule: true, default: { compare: (...a: unknown[]) => mockCompare(...a) } }));
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn() },
}));
let fake: ReturnType<typeof createFakeDb>;
const mockConnect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { resetAuthRateLimitForTests } from "@/lib/security/authRateLimit";
import { resetPasswordAttemptsForTests } from "@/lib/security/passwordAttempts";
import { authOptions, TooManyAttemptsError } from "../auth";

const EMAIL = "Ana@example.com";
const HASH = "stored-hash";
const RIGHT = "right password";
const authorize = (authOptions.providers[1] as any).authorize as (c: unknown, request?: unknown) => Promise<any>;
const from = (ip: string) => ({ headers: new Headers({ "x-forwarded-for": `${ip}, 10.0.0.1` }) });
const signIn = (password: string, email = EMAIL, ip = "203.0.113.7") => authorize({ email, password }, from(ip));
const outcome = (attempt: Promise<any>) => attempt.catch((error) => error.code);
const lookups = () => fake.ops.filter((op) => op.collection === "users");
const ana = () => ({ _id: new ObjectId(), email: EMAIL, password: HASH, emailVerified: true, name: "Ana", isAdmin: true });

beforeEach(() => {
  jest.resetAllMocks();
  resetAuthRateLimitForTests();
  resetPasswordAttemptsForTests();
  mockCompare.mockImplementation(async (password, hash) => password === RIGHT && hash === HASH);
  mockConnect.mockImplementation(async () => ({ db: () => fake.db }));
  fake = createFakeDb({ users: [ana(), { _id: new ObjectId(), email: "google@example.com", provider: "google", emailVerified: true }] });
});

it("AC-0.1 signs in with the stored hash and address, and changes nothing on the account", async () => {
  const before = JSON.stringify(fake.data.users);
  const user = await signIn(RIGHT);
  expect(user).toEqual({ id: String(fake.data.users[0]._id), email: EMAIL, name: "Ana", emailVerified: true });
  expect(JSON.stringify(fake.data.users)).toBe(before);
});

it("AC-1.1 refuses the 11th attempt from one source, also with the right password", async () => {
  for (let i = 0; i < 10; i += 1) expect(await signIn("wrong")).toBeNull();
  await expect(signIn(RIGHT)).rejects.toBeInstanceOf(TooManyAttemptsError);
  await expect(signIn(RIGHT)).rejects.toMatchObject({ code: "too_many_attempts" });
  expect(await signIn(RIGHT, EMAIL, "203.0.113.8")).toMatchObject({ email: EMAIL });
});

it("AC-1.3 a refused attempt looks up no account and compares nothing", async () => {
  for (let i = 0; i < 10; i += 1) await signIn("wrong");
  fake.ops.length = 0;
  mockCompare.mockClear();
  expect(await outcome(signIn(RIGHT))).toBe("too_many_attempts");
  expect(lookups()).toEqual([]);
  expect(mockCompare).not.toHaveBeenCalled();
});

it.each([
  ["wrong password", EMAIL, "wrong"],
  ["unknown address", "nobody@example.com", RIGHT],
  ["account without a password", "google@example.com", RIGHT],
])("AC-1.5 %s: no session, one lookup and one comparison", async (_n, email, password) => {
  expect(await signIn(password, email)).toBeNull();
  expect(lookups().map((op) => op.method)).toEqual(["find"]);
  expect(mockCompare).toHaveBeenCalledTimes(1);
  expect(mockCompare.mock.calls[0][1]).toEqual(expect.any(String));
});

it("AC-1.5 an account without a password never signs in, whatever the comparison says", async () => {
  mockCompare.mockResolvedValue(true);
  expect(await signIn(RIGHT, "google@example.com")).toBeNull();
  expect(await signIn(RIGHT, "nobody@example.com")).toBeNull();
});

it("AC-1.5 the limit reply is the same for a known and an unknown address", async () => {
  const replies = [];
  for (const email of [EMAIL, "nobody@example.com"]) {
    for (let i = 0; i < 10; i += 1) await signIn("wrong", email);
    replies.push(await outcome(signIn("wrong", email)));
  }
  expect(replies).toEqual(["too_many_attempts", "too_many_attempts"]);
});

it("AC-1.7 a successful sign-in clears the counter and records the source", async () => {
  for (let i = 0; i < 9; i += 1) await signIn("wrong");
  await signIn(RIGHT);
  const keys = fake.data.auth_rate_limits.map((d) => d.key);
  expect(keys.filter((k) => k.startsWith("pw:signin:source:"))).toEqual([]);
  expect(keys.filter((k) => k.startsWith("pw:known:"))).toHaveLength(1);
});

it("AC-1.9 signs in while the limit store cannot be used", async () => {
  fake.state.failOn = (op) => op.collection === "auth_rate_limits";
  expect(await signIn(RIGHT)).toMatchObject({ email: EMAIL });
});

it.each([
  ["no credentials", undefined],
  ["an empty password", { email: EMAIL, password: "" }],
  ["an address that is not text", { email: { $ne: null }, password: RIGHT }],
  ["a password that is not text", { email: EMAIL, password: [RIGHT] }],
  ["an address over 1,024 characters", { email: "a".repeat(1025), password: RIGHT }],
])("AC-1.3 %s: no session and nothing counted", async (_n, credentials) => {
  expect(await authorize(credentials, from("203.0.113.7"))).toBeNull();
  expect(fake.ops).toEqual([]);
});

it.each([
  ["a single other letter case", [ana()], "ANA@example.com", EMAIL],
  ["an address the address parser refuses", [{ ...ana(), email: "ana, home" }], "ana, home", "ana, home"],
  ["the exact spelling of two", [{ ...ana(), email: "ANA@example.com" }, ana()], EMAIL, EMAIL],
  ["the only confirmed one of two", [{ ...ana(), email: "ANA@example.com", emailVerified: false }, ana()], "ana@example.com", EMAIL],
])("AC-3.8 AC-3.9 signs in to %s", async (_n, users, typed, stored) => {
  fake = createFakeDb({ users });
  expect(await signIn(RIGHT, typed)).toMatchObject({ email: stored });
  expect(lookups()).toHaveLength(1);
});

it("AC-3.9 a third spelling of two confirmed accounts gets the usual reply after one comparison", async () => {
  fake = createFakeDb({ users: [{ ...ana(), email: "ANA@example.com" }, ana()] });
  expect(await signIn(RIGHT, "ana@example.com")).toBeNull();
  expect(mockCompare).toHaveBeenCalledTimes(1);
});

it("AC-1.5 gives no session and logs when the lookup fails", async () => {
  fake.state.failOn = (op) => op.collection === "users";
  expect(await signIn(RIGHT)).toBeNull();
  expect(mockLogError).toHaveBeenCalledTimes(1);
});
