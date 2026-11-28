import { logger, logError, logWarn, redact } from "@/lib/logger";

describe("logger", () => {
  let errSpy: jest.SpyInstance;
  let warnSpy: jest.SpyInstance;
  let logSpy: jest.SpyInstance;
  const origLevel = process.env.LOG_LEVEL;

  beforeEach(() => {
    delete process.env.LOG_LEVEL;
    errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    warnSpy = jest.spyOn(console, "warn").mockImplementation(() => {});
    logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (origLevel === undefined) delete process.env.LOG_LEVEL;
    else process.env.LOG_LEVEL = origLevel;
  });

  it("emits one JSON line per call mapped to the right console method", () => {
    logger.error("s", "boom");
    logger.warn("s", "careful");
    logger.info("s", "hello");
    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(logSpy).toHaveBeenCalledTimes(1);
    const line = errSpy.mock.calls[0][0];
    expect(typeof line).toBe("string");
    expect(line).not.toContain("\n");
    const parsed = JSON.parse(line);
    expect(parsed).toMatchObject({ level: "error", scope: "s", message: "boom" });
    expect(new Date(parsed.timestamp).toISOString()).toBe(parsed.timestamp);
  });

  it("normalises Error objects", () => {
    logError("api/x", new TypeError("bad"), { userId: "u1", status: 500 });
    const parsed = JSON.parse(errSpy.mock.calls[0][0]);
    expect(parsed.error.name).toBe("TypeError");
    expect(parsed.error.message).toBe("bad");
    expect(parsed.error.stack).toContain("TypeError");
    expect(parsed.status).toBe(500);
    expect(parsed.context).toEqual({ userId: "u1" });
  });

  it("handles non-Error throwables", () => {
    for (const v of ["str", { a: 1 }, null, undefined, 42]) {
      expect(() => logError("s", v)).not.toThrow();
    }
    expect(errSpy).toHaveBeenCalledTimes(5);
    const parsed = JSON.parse(errSpy.mock.calls[0][0]);
    expect(parsed.error.message).toBe("str");
  });

  it("logWarn goes to console.warn", () => {
    logWarn("s", new Error("x"));
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it("redacts sensitive keys at any depth, case-insensitively", () => {
    const out = redact({
      Password: "p",
      nested: { apiKey: "k", deeper: { Authorization: "a" } },
      note: "SECRET-NOTE-123",
      userId: "u1",
    }) as any;
    expect(out.Password).toBe("[REDACTED]");
    expect(out.nested.apiKey).toBe("[REDACTED]");
    expect(out.nested.deeper.Authorization).toBe("[REDACTED]");
    expect(out.note).toBe("[REDACTED]");
    expect(out.userId).toBe("u1");
  });

  it("handles circular references and truncates long strings", () => {
    const a: any = { id: "x" };
    a.self = a;
    expect(() => logger.error("s", "m", { a })).not.toThrow();
    const parsed = JSON.parse(errSpy.mock.calls[0][0]);
    expect(parsed.context.a.self).toBe("[Circular]");

    logger.error("s", "m", { big: "x".repeat(5000) });
    const p2 = JSON.parse(errSpy.mock.calls[1][0]);
    expect(p2.context.big.length).toBeLessThan(600);
  });

  it("scrubs secret-looking substrings in messages and stacks", () => {
    const err = new Error(
      "Bearer abc.def-123 sk-abcdefghij1234 gsk_abcdefghij1234 AIzaSyABCDEFGHIJKLMN mongodb+srv://user:pass@host/db ?token=zzz user@example.com"
    );
    logError("s", err);
    const line = errSpy.mock.calls[0][0];
    for (const secret of [
      "abc.def-123",
      "sk-abcdefghij1234",
      "gsk_abcdefghij1234",
      "AIzaSyABCDEFGHIJKLMN",
      "user:pass",
      "token=zzz",
      "user@example.com",
    ]) {
      expect(line).not.toContain(secret);
    }
  });

  it("never throws, even if console throws or context getter throws", () => {
    errSpy.mockImplementation(() => {
      throw new Error("console broke");
    });
    expect(() => logError("s", new Error("x"))).not.toThrow();
    errSpy.mockImplementation(() => {});
    const ctx = {
      get bad() {
        throw new Error("getter");
      },
    };
    expect(() => logger.error("s", "m", ctx)).not.toThrow();
  });

  it("respects LOG_LEVEL", () => {
    process.env.LOG_LEVEL = "silent";
    logger.error("s", "m");
    expect(errSpy).not.toHaveBeenCalled();

    process.env.LOG_LEVEL = "error";
    logger.warn("s", "m");
    logger.info("s", "m");
    expect(warnSpy).not.toHaveBeenCalled();
    expect(logSpy).not.toHaveBeenCalled();
    logger.error("s", "m");
    expect(errSpy).toHaveBeenCalledTimes(1);

    process.env.LOG_LEVEL = "bogus";
    logger.info("s", "m");
    expect(logSpy).toHaveBeenCalledTimes(1);
  });
});
