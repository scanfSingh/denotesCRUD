/** @jest-environment node */
import fs from "fs";
import path from "path";

const mockNextAuth = jest.fn((_config: unknown) => ({ auth: jest.fn() }));
jest.mock("next-auth", () => ({ __esModule: true, default: (c: unknown) => mockNextAuth(c), CredentialsSignin: class extends Error {} }));
jest.mock("next-auth/providers/credentials", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("next-auth/providers/google", () => ({ __esModule: true, default: (o: unknown) => o }));
jest.mock("bcryptjs", () => ({ __esModule: true, default: { compare: jest.fn() } }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: jest.fn() } }));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));

const OLD = { ...process.env };
function setEnv(nodeEnv: string, vars: Record<string, string> = {}) {
  process.env = { ...OLD } as NodeJS.ProcessEnv;
  delete process.env.AUTH_SECRET;
  delete process.env.NEXTAUTH_SECRET;
  Object.defineProperty(process.env, "NODE_ENV", { value: nodeEnv, configurable: true, writable: true });
  Object.assign(process.env, vars);
}

function loadAuth() {
  let mod: typeof import("../auth") | undefined;
  jest.isolateModules(() => {
    mod = require("../auth");
  });
  return mod!;
}

beforeEach(() => {
  mockNextAuth.mockClear();
  jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
  process.env = OLD;
});

it("importing lib/auth with no secret and NODE_ENV=production does not throw", () => {
  setEnv("production");
  expect(() => loadAuth()).not.toThrow();
  expect(mockNextAuth).toHaveBeenCalledTimes(1);
  expect(typeof mockNextAuth.mock.calls[0][0]).toBe("function");
});

it("the config function throws in production without a secret", () => {
  setEnv("production");
  loadAuth();
  const fn = mockNextAuth.mock.calls[0][0] as () => unknown;
  expect(() => fn()).toThrow(/openssl rand -base64 32/);
});

it("the config function returns the config with the secret when set", () => {
  const secret = "a-very-long-and-random-secret-value-1234567890";
  setEnv("production", { AUTH_SECRET: secret });
  loadAuth();
  const fn = mockNextAuth.mock.calls[0][0] as () => { secret: string; session: unknown };
  const cfg = fn();
  expect(cfg.secret).toBe(secret);
  expect(cfg.session).toEqual({ strategy: "jwt" });
});

it("authOptions has no static secret and lib/auth.ts has no hard-coded default", () => {
  setEnv("production", { AUTH_SECRET: "x".repeat(40) });
  const { authOptions } = loadAuth();
  expect((authOptions as Record<string, unknown>).secret).toBeUndefined();
  const src = fs.readFileSync(path.join(__dirname, "..", "auth.ts"), "utf8");
  expect(src).not.toContain("your-secret-key-change-in-production");
});
