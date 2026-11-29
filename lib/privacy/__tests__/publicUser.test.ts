import {
  MAX_NAME_LENGTH,
  clampName,
  looksLikeEmail,
  maskEmailsInText,
  publicDisplayName,
  sanitizeStoredName,
  toPublicUser,
} from "../publicUser";

describe("publicUser helpers", () => {
  it("looksLikeEmail", () => {
    expect(looksLikeEmail(" a@b.com ")).toBe(true);
    expect(looksLikeEmail("Bob Smith")).toBe(false);
    expect(looksLikeEmail(null)).toBe(false);
  });

  it("maskEmailsInText masks inline emails", () => {
    expect(maskEmailsInText("Bob bob@gmail.com")).toBe("Bob b***@gmail.com");
    expect(maskEmailsInText("Bob bob@gmail.com")).not.toContain("bob@");
    expect(maskEmailsInText(undefined)).toBe("");
  });

  it("sanitizeStoredName", () => {
    expect(sanitizeStoredName("  Alice  ")).toBe("Alice");
    expect(sanitizeStoredName("alice@gmail.com")).toBe("a***@gmail.com");
    expect(sanitizeStoredName("   ")).toBe("");
    expect(sanitizeStoredName(null)).toBe("");
  });

  it("publicDisplayName falls back to masked email then Unnamed user", () => {
    expect(publicDisplayName({ name: "Alice", email: "alice@gmail.com" })).toBe("Alice");
    expect(publicDisplayName({ name: "", email: "alice@gmail.com" })).toBe("a***@gmail.com");
    expect(publicDisplayName({ name: "alice@gmail.com", email: "alice@gmail.com" })).toBe("a***@gmail.com");
    expect(publicDisplayName({})).toBe("Unnamed user");
  });

  it("toPublicUser exposes exactly _id, name, maskedEmail", () => {
    const out = toPublicUser({
      _id: { toString: () => "abc" },
      name: "Alice",
      email: "alice@gmail.com",
      password: "hash",
    });
    expect(Object.keys(out).sort()).toEqual(["_id", "maskedEmail", "name"]);
    expect(out).toEqual({ _id: "abc", name: "Alice", maskedEmail: "a***@gmail.com" });
  });
});

describe("publicUser performance and length cap", () => {
  const time = (fn: () => unknown) => {
    const t = Date.now();
    fn();
    return Date.now() - t;
  };

  it("handles huge inputs in linear time", () => {
    const inputs = ["a".repeat(200000), "a@".repeat(100000), ("a".repeat(50) + " x@y.com ").repeat(20000)];
    for (const input of inputs) {
      expect(time(() => maskEmailsInText(input))).toBeLessThan(100);
      expect(time(() => sanitizeStoredName(input))).toBeLessThan(100);
      expect(time(() => publicDisplayName({ name: input }))).toBeLessThan(100);
    }
  });

  it("does not leak raw emails in mixed long input", () => {
    const out = sanitizeStoredName(("bob@secret-corp.com ").repeat(50));
    expect(out).not.toContain("bob@secret-corp.com");
    expect(out.length).toBeLessThanOrEqual(MAX_NAME_LENGTH + 100);
  });

  it("clampName trims and caps length", () => {
    expect(clampName("  Alice  ")).toBe("Alice");
    expect(clampName("a".repeat(500))).toHaveLength(MAX_NAME_LENGTH);
    expect(clampName(undefined)).toBe("");
    expect(sanitizeStoredName("b".repeat(500))).toHaveLength(MAX_NAME_LENGTH);
  });
});

describe("maskEmailsInText token semantics", () => {
  it("masks emails preceded by leading @ runs", () => {
    for (const input of ["@@a@b.com", "@a@b.com", "(@a@b.com)", "@@@x@y.io", "@bob@x.com"]) {
      const out = maskEmailsInText(input);
      expect(out).toContain("***");
      expect(out).not.toMatch(/a@b\.com|x@y\.io|bob@x\.com/);
    }
    expect(maskEmailsInText("@@a@b.com")).toBe("@@" + maskEmailsInText("a@b.com"));
    expect(maskEmailsInText("@@@x@y.io")).toBe("@@@" + maskEmailsInText("x@y.io"));
  });

  it("masks chained and doubled @ cases", () => {
    const chained = maskEmailsInText("a@b@c.com");
    expect(chained).toContain("***");
    expect(chained).not.toContain("a@b");
    expect(chained).not.toContain("b@c.com");
    expect(maskEmailsInText("x@@y")).toBe("x@@y");
  });

  it("leaves lone leading or trailing @ untouched", () => {
    expect(maskEmailsInText("foo@")).toBe("foo@");
    expect(maskEmailsInText("@foo")).toBe("@foo");
    expect(maskEmailsInText("hi @foo and bar@")).toBe("hi @foo and bar@");
  });

  it("never leaves an old-regex email match unmasked (seeded property test)", () => {
    let seed = 0x9e3779b9;
    const rand = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const alphabet = ["a", "b", ".", "@", " ", "(", ")", "<"];
    for (let c = 0; c < 5000; c++) {
      const len = 1 + Math.floor(rand() * 40);
      let input = "";
      for (let i = 0; i < len; i++) input += alphabet[Math.floor(rand() * alphabet.length)];
      const out = maskEmailsInText(input);
      for (const m of out.match(/[^\s@]+@[^\s@]+/g) ?? []) {
        if (!m.includes("***")) throw new Error(`leak in ${JSON.stringify(input)} -> ${JSON.stringify(out)}`);
      }
    }
  });
});
