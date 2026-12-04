/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a) }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
const mockIsAdmin = jest.fn();
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: () => mockIsAdmin() }));

import { GET } from "../test/route";

function allBooleans(v: unknown): boolean {
  if (v && typeof v === "object") return Object.values(v).every(allBooleans);
  return typeof v === "boolean";
}

beforeEach(() => {
  jest.clearAllMocks();
  process.env.MONGODB_URI = "mongodb://secret-host/db";
  process.env.OPENAI_API_KEY = "sk-secret";
});

it("401 when signed out", async () => {
  mockAuth.mockResolvedValue(null);
  expect((await GET()).status).toBe(401);
});

it("403 for a non-admin", async () => {
  mockAuth.mockResolvedValue({ user: { id: "u" } });
  mockIsAdmin.mockResolvedValue(false);
  expect((await GET()).status).toBe(403);
});

it("returns only booleans for an admin", async () => {
  mockAuth.mockResolvedValue({ user: { id: "u" } });
  mockIsAdmin.mockResolvedValue(true);
  const res = await GET();
  expect(res.status).toBe(200);
  const body = await res.json();
  expect(allBooleans(body)).toBe(true);
  expect(body).toEqual({ ready: true, checks: { mongodbUri: true, openaiKey: true } });
  expect(JSON.stringify(body)).not.toContain("secret");
});

it("ready is false when either check is missing", async () => {
  mockAuth.mockResolvedValue({ user: { id: "u" } });
  mockIsAdmin.mockResolvedValue(true);
  delete process.env.OPENAI_API_KEY;
  expect(await (await GET()).json()).toEqual({ ready: false, checks: { mongodbUri: true, openaiKey: false } });
  process.env.OPENAI_API_KEY = "sk-secret";
  delete process.env.MONGODB_URI;
  expect((await (await GET()).json()).ready).toBe(false);
});

it("500 is generic and does not echo the error message", async () => {
  mockAuth.mockRejectedValue(new Error("db password hunter2"));
  const res = await GET();
  expect(res.status).toBe(500);
  expect(await res.json()).toEqual({ error: "Internal server error" });
});
