/** @jest-environment node */
jest.mock("mongodb", () => require("@/lib/invites/__testutils__/mongodbMock"));
jest.mock("next-auth", () => ({ __esModule: true, default: () => ({ auth: jest.fn() }), CredentialsSignin: class extends Error {} }));
jest.mock("next-auth/providers/credentials", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("next-auth/providers/google", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: { compare: jest.fn() } }));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { social: { invites: false } } }));
jest.mock("next/headers", () => ({ cookies: async () => ({ get: jest.fn(), delete: jest.fn(), set: jest.fn() }) }));

let fake: ReturnType<typeof createFakeDb>;
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => fake.db }) },
}));

import { ObjectId } from "mongodb";
import { createFakeDb } from "@/lib/invites/__testutils__/fakeDb";
import { authOptions } from "../auth";

const EMAIL = "someone@x.com";
const signIn = () =>
  (authOptions.callbacks.signIn as any)({
    user: { email: EMAIL, name: "G", image: "i" },
    account: { provider: "google", providerAccountId: "pid" },
  });

describe("Google sign-in marks users verified (basis for env admin)", () => {
  it("inserts new users with emailVerified: true", async () => {
    fake = createFakeDb({ users: [] });
    expect(await signIn()).toBe(true);
    expect(fake.data.users.find((u) => u.email === EMAIL)!.emailVerified).toBe(true);
  });

  it("sets emailVerified on an existing unverified user", async () => {
    fake = createFakeDb({ users: [{ _id: new ObjectId(), email: EMAIL, emailVerified: false }] });
    expect(await signIn()).toBe(true);
    expect(fake.data.users.find((u) => u.email === EMAIL)!.emailVerified).toBe(true);
  });
});
