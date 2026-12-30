/** @jest-environment node */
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
jest.mock("@/lib/security/passwordAttempts", () => ({ allowPasswordAttempt: async () => true, passwordAccepted: async () => {} }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn() } }));
/** The one stored account, or null. */
const mockFind = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ find: () => ({ toArray: async () => [await mockFind()].filter(Boolean) }) }) }) }) },
}));

import { ObjectId } from "mongodb";
import { authOptions, EmailNotVerifiedError } from "../auth";

const authorize = (authOptions.providers[1] as any).authorize as (c: any) => Promise<any>;
const creds = { email: "a@b.co", password: "pw" };
const id = new ObjectId();

beforeEach(() => {
  jest.clearAllMocks();
  mockCompare.mockResolvedValue(true);
});

it("throws email_not_verified for a correct password on an unverified user", async () => {
  mockFind.mockResolvedValue({ _id: id, email: "a@b.co", password: "h", emailVerified: false });
  await expect(authorize(creds)).rejects.toBeInstanceOf(EmailNotVerifiedError);
  await expect(authorize(creds)).rejects.toMatchObject({ code: "email_not_verified" });
});

it("treats a missing emailVerified field as unverified", async () => {
  mockFind.mockResolvedValue({ _id: id, email: "a@b.co", password: "h" });
  await expect(authorize(creds)).rejects.toMatchObject({ code: "email_not_verified" });
});

it("stays generic for wrong password, unknown email and password-less accounts", async () => {
  mockFind.mockResolvedValue({ _id: id, email: "a@b.co", password: "h", emailVerified: false });
  mockCompare.mockResolvedValue(false);
  expect(await authorize(creds)).toBeNull();
  mockFind.mockResolvedValue(null);
  expect(await authorize(creds)).toBeNull();
  mockFind.mockResolvedValue({ _id: id, email: "a@b.co", emailVerified: false });
  expect(await authorize(creds)).toBeNull();
});

it("signs in a verified user", async () => {
  mockFind.mockResolvedValue({ _id: id, email: "a@b.co", password: "h", emailVerified: true, name: "A" });
  expect(await authorize(creds)).toMatchObject({ id: id.toString(), email: "a@b.co", emailVerified: true });
});
