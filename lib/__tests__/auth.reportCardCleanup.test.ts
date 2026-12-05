/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("next-auth", () => ({ __esModule: true, default: () => ({ auth: jest.fn() }), CredentialsSignin: class extends Error {} }));
jest.mock("next-auth/providers/credentials", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("next-auth/providers/google", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: { compare: jest.fn() } }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn() } }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { social: { invites: false } } }));
jest.mock("next/headers", () => ({ cookies: async () => ({ get: jest.fn(), delete: jest.fn(), set: jest.fn() }) }));
const mockDelete = jest.fn();
jest.mock("@/lib/reportCard/store", () => ({ deleteReportCardForUser: (...a: unknown[]) => mockDelete(...a) }));

let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => fake.db }) },
}));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { authOptions } from "../auth";

const signIn = () =>
  (authOptions.callbacks.signIn as any)({
    user: { email: "o@x.com", name: "G", image: "i" },
    account: { provider: "google", providerAccountId: "pid" },
  });

const seed = () => {
  const _id = new ObjectId();
  fake = createFakeDb({ users: [{ _id, email: "o@x.com", password: "h", emailVerified: false }] });
  return _id;
};

beforeEach(() => mockDelete.mockReset());

it("removes the report card when an unverified user is replaced", async () => {
  const id = seed();
  expect(await signIn()).toBe(true);
  expect(mockDelete).toHaveBeenCalledWith(id);
});

it("does not throw when the cleanup fails", async () => {
  seed();
  mockDelete.mockRejectedValue(new Error("boom"));
  expect(await signIn()).toBe(true);
});
