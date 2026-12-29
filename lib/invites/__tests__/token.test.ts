import crypto from "crypto";
import {
  INVITE_TOKEN_RE,
  expiryFrom,
  generateEmailToken,
  generateLinkToken,
  getInviteSecret,
  hashToken,
  hmacEmail,
  isValidInviteEmail,
  isValidTokenFormat,
  normalizeEmail,
  safeEqualHex,
} from "../token";

const OLD = { ...process.env };
beforeEach(() => {
  process.env = { ...OLD, INVITE_TOKEN_SECRET: "s3cret-for-tests" };
});
afterAll(() => {
  process.env = OLD;
});

describe("token format", () => {
  it("accepts 43-char base64url and rejects everything else", () => {
    const good = generateEmailToken();
    expect(good).toHaveLength(43);
    expect(isValidTokenFormat(good)).toBe(true);
    const bad: unknown[] = [
      "",
      good.slice(0, 42),
      good + "A",
      "+".repeat(43),
      "a".repeat(10000),
      { $ne: 1 },
      ["a".repeat(43)],
      null,
      undefined,
      123,
    ];
    for (const b of bad) expect(isValidTokenFormat(b)).toBe(false);
    expect(INVITE_TOKEN_RE.test(good + "\n")).toBe(false);
  });

  it("generates 1000 unique tokens", () => {
    const set = new Set(Array.from({ length: 1000 }, () => generateEmailToken()));
    expect(set.size).toBe(1000);
  });
});

describe("hashing and constant-time compare", () => {
  it("hashToken is SHA-256 hex and a flipped character gives a different hash", () => {
    const t = generateEmailToken();
    expect(hashToken(t)).toMatch(/^[0-9a-f]{64}$/);
    const flipped = (t[0] === "A" ? "B" : "A") + t.slice(1);
    expect(hashToken(flipped)).not.toBe(hashToken(t));
  });

  it("safeEqualHex uses timingSafeEqual with equal-length buffers", () => {
    const spy = jest.spyOn(crypto, "timingSafeEqual");
    const h = hashToken("x");
    expect(safeEqualHex(h, h)).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);
    const [a, b] = spy.mock.calls[0] as [Buffer, Buffer];
    expect(a.length).toBe(b.length);
    spy.mockRestore();
  });

  it("safeEqualHex rejects mismatches, bad lengths and non-strings without throwing", () => {
    const h = hashToken("x");
    expect(safeEqualHex(h, hashToken("y"))).toBe(false);
    expect(safeEqualHex(h, h.slice(2))).toBe(false);
    expect(safeEqualHex(h, "zz".repeat(32))).toBe(false);
    expect(safeEqualHex(undefined, h)).toBe(false);
    expect(safeEqualHex("", "")).toBe(false);
  });
});

describe("link tokens and secret", () => {
  it("is deterministic per (inviter, nonce) and changes when the nonce rotates", () => {
    const a = generateLinkToken("u1", "n1");
    expect(a).toBe(generateLinkToken("u1", "n1"));
    expect(a).not.toBe(generateLinkToken("u1", "n2"));
    expect(a).not.toBe(generateLinkToken("u2", "n1"));
    expect(isValidTokenFormat(a)).toBe(true);
  });

  it("getInviteSecret prefers INVITE_TOKEN_SECRET, falls back to NEXTAUTH_SECRET, throws when unset", () => {
    expect(getInviteSecret()).toBe("s3cret-for-tests");
    delete process.env.INVITE_TOKEN_SECRET;
    process.env.NEXTAUTH_SECRET = "nextauth";
    expect(getInviteSecret()).toBe("nextauth");
    delete process.env.NEXTAUTH_SECRET;
    expect(() => getInviteSecret()).toThrow();
    expect(() => generateLinkToken("u", "n")).toThrow();
    expect(() => hmacEmail("a@b.co")).toThrow();
  });

  it("never uses the insecure default from lib/auth", () => {
    delete process.env.INVITE_TOKEN_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    delete process.env.AUTH_SECRET;
    expect(() => getInviteSecret()).toThrow();
  });

  it("falls back to AUTH_SECRET and never returns the dev fallback, even in development", () => {
    delete process.env.INVITE_TOKEN_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    process.env.AUTH_SECRET = "from-auth-secret";
    expect(getInviteSecret()).toBe("from-auth-secret");
    delete process.env.AUTH_SECRET;
    Object.defineProperty(process.env, "NODE_ENV", { value: "development", configurable: true, writable: true });
    expect(() => getInviteSecret()).toThrow("Invite secret is not configured");
  });
});

describe("email helpers", () => {
  it("normalises and HMACs case/whitespace variants identically", () => {
    expect(normalizeEmail("  Bob@Example.COM ")).toBe("bob@example.com");
    expect(hmacEmail(" BOB@example.com")).toBe(hmacEmail("bob@example.com"));
    expect(hmacEmail("bob@example.com")).not.toContain("bob");
  });

  it("validates a single address only", () => {
    expect(isValidInviteEmail("a@b.co")).toBe(true);
    expect(isValidInviteEmail("  a@b.co  ")).toBe(true);
    const bad = [
      "",
      "plain",
      "a@b",
      "a@b.co, c@d.co",
      "a@b.co c@d.co",
      "a@b.co\r\nBcc: x@y.co",
      "a b@c.co",
      "a@b.co\u0000",
      `${"a".repeat(250)}@b.co`,
      "<a@b.co>",
      42,
      null,
    ];
    for (const b of bad) expect(isValidInviteEmail(b)).toBe(false);
  });

  it("uses the shared address parser", () => {
    for (const ok of ["Ada+Notes@Example.com", "user@उदाहरण.भारत", "user@xn--p1b6ci4b4b3a.xn--h2brj9c"]) {
      expect(isValidInviteEmail(ok)).toBe(true);
    }
    for (const bad of ["a(x)@b.co", "a@-b.co", "a:b@c.co", "a\uff0cc@d.co", `${"a".repeat(65)}@b.co`]) {
      expect(isValidInviteEmail(bad)).toBe(false);
    }
  });

  it("expiryFrom adds 14 days", () => {
    const d = new Date("2026-01-01T00:00:00Z");
    expect(expiryFrom(d).toISOString()).toBe("2026-01-15T00:00:00.000Z");
  });
});
