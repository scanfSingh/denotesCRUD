/** @jest-environment node */
import {
  __resetAuthSecretWarningsForTests,
  getAuthSecret,
  getConfiguredAuthSecret,
} from "../authSecret";

const OLD = { ...process.env };
const LONG = "a-very-long-and-random-secret-value-1234567890";
let warn: jest.SpyInstance;
let log: jest.SpyInstance;
let error: jest.SpyInstance;

function setEnv(nodeEnv: string, vars: Record<string, string | undefined> = {}) {
  process.env = { ...OLD } as NodeJS.ProcessEnv;
  delete process.env.AUTH_SECRET;
  delete process.env.NEXTAUTH_SECRET;
  Object.defineProperty(process.env, "NODE_ENV", { value: nodeEnv, configurable: true, writable: true });
  for (const [k, v] of Object.entries(vars)) if (v !== undefined) process.env[k] = v;
}

function consoleText() {
  return [...warn.mock.calls, ...log.mock.calls, ...error.mock.calls].flat().join("\n");
}

beforeEach(() => {
  __resetAuthSecretWarningsForTests();
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  log = jest.spyOn(console, "log").mockImplementation(() => {});
  error = jest.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  jest.restoreAllMocks();
  process.env = OLD;
});

describe("getConfiguredAuthSecret", () => {
  it("prefers AUTH_SECRET, then NEXTAUTH_SECRET, trims, treats empty as unset", () => {
    setEnv("production", { AUTH_SECRET: " a ", NEXTAUTH_SECRET: "b" });
    expect(getConfiguredAuthSecret()).toBe("a");
    setEnv("production", { NEXTAUTH_SECRET: "b" });
    expect(getConfiguredAuthSecret()).toBe("b");
    setEnv("production", { AUTH_SECRET: "  ", NEXTAUTH_SECRET: "b" });
    expect(getConfiguredAuthSecret()).toBe("b");
    setEnv("development");
    expect(getConfiguredAuthSecret()).toBeUndefined();
  });
});

describe("getAuthSecret in production", () => {
  it("throws an actionable error when missing", () => {
    setEnv("production");
    expect(() => getAuthSecret()).toThrow(/AUTH_SECRET/);
    expect(() => getAuthSecret()).toThrow(/NEXTAUTH_SECRET/);
    expect(() => getAuthSecret()).toThrow(/openssl rand -base64 32/);
  });

  it("resolves AUTH_SECRET, AUTH_SECRET wins, NEXTAUTH_SECRET alone works", () => {
    setEnv("production", { AUTH_SECRET: LONG });
    expect(getAuthSecret()).toBe(LONG);
    setEnv("production", { AUTH_SECRET: LONG, NEXTAUTH_SECRET: LONG + "-other" });
    expect(getAuthSecret()).toBe(LONG);
    setEnv("production", { NEXTAUTH_SECRET: LONG + "-other" });
    expect(getAuthSecret()).toBe(LONG + "-other");
  });

  it.each([
    "your-secret-key-change-in-production",
    "your-secret-key-here",
    "changeme",
    "change-me",
    "secret",
    "password",
    "  ChangeMe ",
  ])("rejects placeholder %p without echoing it", (value) => {
    setEnv("production", { NEXTAUTH_SECRET: value });
    let message = "";
    try {
      getAuthSecret();
    } catch (e) {
      message = (e as Error).message;
    }
    expect(message).not.toBe("");
    // "secret"/"password" are ordinary words in the message; check the distinctive values only.
    if (value.trim().length > 8) {
      expect(message.toLowerCase()).not.toContain(value.trim().toLowerCase());
      expect(consoleText().toLowerCase()).not.toContain(value.trim().toLowerCase());
    }
  });

  it("warns once for a 31-char secret, not for 32, and never logs the value", () => {
    setEnv("production");
    process.env.AUTH_SECRET = "Zx9".repeat(10) + "q"; // 31 chars, non-placeholder
    const value = process.env.AUTH_SECRET;
    expect(getAuthSecret()).toBe(value);
    getAuthSecret();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(consoleText()).not.toContain(value);

    warn.mockClear();
    __resetAuthSecretWarningsForTests();
    process.env.AUTH_SECRET = "Zx9".repeat(10) + "qq"; // 32 chars
    getAuthSecret();
    expect(warn).not.toHaveBeenCalled();
  });
});

describe("getAuthSecret outside production", () => {
  it.each(["development", "test"])("returns a fallback and warns once in %s", (env) => {
    setEnv(env);
    const a = getAuthSecret();
    const b = getAuthSecret();
    expect(a).toBeTruthy();
    expect(b).toBe(a);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(consoleText()).not.toContain(a);
  });

  it("uses the configured secret when present, without warning", () => {
    setEnv("development", { AUTH_SECRET: "configured" });
    expect(getAuthSecret()).toBe("configured");
    expect(warn).not.toHaveBeenCalled();
  });

  it("never returns the dev fallback in production (it is rejected as a placeholder)", () => {
    setEnv("development");
    const fallback = getAuthSecret();
    setEnv("production", { AUTH_SECRET: fallback });
    expect(() => getAuthSecret()).toThrow();
  });
});
