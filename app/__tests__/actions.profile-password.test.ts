/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
const ID = "a".repeat(24);
jest.mock("@/lib/auth", () => ({ auth: async () => ({ user: { id: "a".repeat(24) } }) }));
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockCompare = jest.fn();
jest.mock("bcryptjs", () => ({
  __esModule: true,
  default: { hash: async (v: string) => `hash of ${v}`, compare: (...a: unknown[]) => mockCompare(...a) },
}));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("next/server", () => ({ after: jest.fn() }));
jest.mock("next/headers", () => ({
  headers: async () => ({ get: (k: string) => (k === "x-forwarded-for" ? "203.0.113.7" : null) }),
}));
jest.mock("@/lib/email", () => ({}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));
let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: async () => ({ db: () => fake.db }) } }));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { resetAuthRateLimitForTests } from "@/lib/security/authRateLimit";
import { allowPasswordAttempt, resetPasswordAttemptsForTests } from "@/lib/security/passwordAttempts";
import { updateUserProfile } from "../actions";

const EMAIL = "ana@example.com";
const change = (currentPassword: string, name = "New name") => {
  const form = new FormData();
  form.set("name", name);
  form.set("currentPassword", currentPassword);
  form.set("newPassword", "new password");
  return updateUserProfile(form);
};
const user = () => fake.data.users[0];
const counters = () => (fake.data.auth_rate_limits ?? []).map((d) => d.key as string);

beforeEach(() => {
  jest.clearAllMocks();
  resetAuthRateLimitForTests();
  resetPasswordAttemptsForTests();
  mockCompare.mockImplementation(async (password, hash) => password === "current" && hash === "h");
  fake = createFakeDb({ users: [{ _id: new ObjectId(ID), email: EMAIL, name: "Ana", password: "h", emailVerified: true }] });
});

it("AC-1.8 saves the name and the new password after a correct one", async () => {
  expect(await change("current")).toEqual({ success: true });
  expect(user()).toMatchObject({ name: "New name", password: "hash of new password" });
  expect(counters().filter((k) => !k.includes(":total:"))).toEqual([expect.stringMatching(/^pw:known:/)]);
});

it("AC-1.8 saves nothing after a wrong password", async () => {
  expect(await change("wrong")).toEqual({ success: false, error: "Current password is incorrect" });
  expect(user()).toMatchObject({ name: "Ana", password: "h" });
});

it("AC-1.8 refuses the 11th check before comparing, and saves nothing", async () => {
  for (let i = 0; i < 10; i += 1) await change("wrong");
  mockCompare.mockClear();
  expect(await change("current")).toEqual({
    success: false,
    code: "limited",
    error: "Too many attempts. Wait 15 minutes or reset your password. Nothing was changed.",
  });
  expect(mockCompare).not.toHaveBeenCalled();
  expect(user()).toMatchObject({ name: "Ana", password: "h" });
});

it("AC-1.8 counts separately from sign-in", async () => {
  for (let i = 0; i < 11; i += 1) await change("wrong");
  expect(await allowPasswordAttempt({ kind: "signin", address: EMAIL }, "203.0.113.7")).toBe(true);
});

it("AC-1.8 explains an account without a password, and saves and counts nothing", async () => {
  delete user().password;
  expect(await change("current")).toEqual({
    success: false,
    code: "no-password",
    error: "This account has no password yet. To add one, ask for a reset link.",
  });
  expect(user().name).toBe("Ana");
  expect(counters()).toEqual([]);
  expect(mockLogError).not.toHaveBeenCalled();
});

it("AC-1.8 a name change alone counts nothing", async () => {
  const form = new FormData();
  form.set("name", "New name");
  expect(await updateUserProfile(form)).toEqual({ success: true });
  expect(counters()).toEqual([]);
});
