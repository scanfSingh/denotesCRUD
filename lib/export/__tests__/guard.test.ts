/** @jest-environment node */
const mockAuth = jest.fn();
const mockFlags = jest.fn();
const mockConsume = jest.fn();

jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockFlags() }));
jest.mock("@/lib/security/authRateLimit", () => ({
  ...jest.requireActual("@/lib/security/authRateLimit"),
  consumeAuthLimit: (...a: unknown[]) => mockConsume(...a),
}));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));

import { featureFlags } from "@/lib/featureFlags";
import { handleExport } from "@/lib/export/guard";
import { hashKey } from "@/lib/security/authRateLimit";

const USER = "a".repeat(24);
const req = (headers: Record<string, string> = {}) => new Request("http://x/api/export/all?userId=other", { headers });
const build = jest.fn(async () => new Response("ok"));

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.mockResolvedValue({ downloads: { enabled: true } });
  mockAuth.mockResolvedValue({ user: { id: USER } });
  mockConsume.mockResolvedValue({ allowed: true, count: 1 });
});

it("is off by default", () => {
  expect(featureFlags.downloads.enabled).toBe(false);
});

it("returns 404 when the flag is off, before looking at the session", async () => {
  mockFlags.mockResolvedValue({ downloads: { enabled: false } });
  expect((await handleExport(req(), "one", build)).status).toBe(404);
  expect(mockAuth).not.toHaveBeenCalled();
});

it("stays off when the flag read fails", async () => {
  mockFlags.mockRejectedValue(new Error("db"));
  expect((await handleExport(req(), "one", build)).status).toBe(404);
});

it("returns 401 signed out", async () => {
  mockAuth.mockResolvedValue(null);
  expect((await handleExport(req(), "one", build)).status).toBe(401);
  expect(mockConsume).not.toHaveBeenCalled();
});

it("returns 403 cross-site without using quota", async () => {
  expect((await handleExport(req({ "sec-fetch-site": "cross-site" }), "bulk", build)).status).toBe(403);
  expect(mockConsume).not.toHaveBeenCalled();
});

it.each([
  ["bulk" as const, 5, 3_600_000],
  ["one" as const, 60, 600_000],
])("limits %s downloads per user", async (kind, limit, windowMs) => {
  await handleExport(req(), kind, build);
  expect(mockConsume).toHaveBeenCalledWith(`export:${kind}:${hashKey(USER)}`, limit, windowMs);

  mockConsume.mockResolvedValue({ allowed: false, count: limit + 1 });
  build.mockClear();
  const res = await handleExport(req(), kind, build);
  expect(res.status).toBe(429);
  expect(res.headers.get("Retry-After")).toBe(String(windowMs / 1000));
  expect((await res.json()).error).toMatch(/download limit/);
  expect(build).not.toHaveBeenCalled();
});

it("passes only the session user to the builder", async () => {
  expect((await handleExport(req(), "one", build)).status).toBe(200);
  expect(build).toHaveBeenCalledWith(USER);
});
