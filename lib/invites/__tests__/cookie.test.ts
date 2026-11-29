const store = { get: jest.fn(), delete: jest.fn(), set: jest.fn() };
const mockCookies = jest.fn(async () => store);
jest.mock("next/headers", () => ({ cookies: () => mockCookies() }));

import { INVITE_COOKIE, clearInviteCookie, inviteCookieOptions, readInviteCookie } from "../cookie";
import { generateEmailToken } from "../token";

beforeEach(() => jest.clearAllMocks());

it("cookie options: httpOnly, lax, path /, 1h, secure only in production", () => {
  const env = process.env as Record<string, string | undefined>;
  const prev = env.NODE_ENV;
  env.NODE_ENV = "production";
  expect(inviteCookieOptions()).toEqual({ httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 3600 });
  env.NODE_ENV = "development";
  expect(inviteCookieOptions().secure).toBe(false);
  env.NODE_ENV = prev;
  expect(INVITE_COOKIE).toBe("denotes_invite");
});

it("reads a well-formed token", async () => {
  const t = generateEmailToken();
  store.get.mockReturnValue({ value: t });
  expect(await readInviteCookie()).toBe(t);
  expect(store.get).toHaveBeenCalledWith("denotes_invite");
});

it("returns null for missing or malformed values and never throws", async () => {
  store.get.mockReturnValue(undefined);
  expect(await readInviteCookie()).toBeNull();
  store.get.mockReturnValue({ value: "short" });
  expect(await readInviteCookie()).toBeNull();
  mockCookies.mockRejectedValueOnce(new Error("no request scope"));
  expect(await readInviteCookie()).toBeNull();
});

it("clearInviteCookie deletes the cookie and swallows errors", async () => {
  await clearInviteCookie();
  expect(store.delete).toHaveBeenCalledWith("denotes_invite");
  mockCookies.mockRejectedValueOnce(new Error("read-only"));
  await expect(clearInviteCookie()).resolves.toBeUndefined();
});
