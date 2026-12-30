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
  /** Processor time in ms, best of three. Unlike elapsed time, other busy processes barely change it. */
  const cpuMs = (fn: () => unknown) => {
    const runs = [1, 2, 3].map(() => {
      const start = process.cpuUsage();
      fn();
      const { user, system } = process.cpuUsage(start);
      return (user + system) / 1000;
    });
    return Math.min(...runs);
  };
  // Each size is 8 times the one before: linear work costs about 8 times more, quadratic work 64 times.
  const SIZES = [1 / 64, 1 / 8, 1];
  const MAX_GROWTH = 24;
  /** Below this, a measurement is mostly noise. */
  const FLOOR_MS = 4;

  const inputs: [string, (size: number) => string][] = [
    ["one long word", (size) => "a".repeat(200000 * size)],
    ["a chain of @ signs", (size) => "a@".repeat(100000 * size)],
    ["many words and emails", (size) => ("a".repeat(50) + " x@y.com ").repeat(20000 * size)],
  ];
  const functions: [string, (input: string) => unknown][] = [
    ["maskEmailsInText", maskEmailsInText],
    ["sanitizeStoredName", sanitizeStoredName],
    ["publicDisplayName", (input) => publicDisplayName({ name: input })],
  ];

  describe.each(inputs)("handles %s in linear time", (_input, build) => {
    it.each(functions)("%s", (_name, fn) => {
      let previous: number | null = null;
      for (const size of SIZES) {
        const input = build(size);
        const cost = cpuMs(() => fn(input));
        if (previous !== null) expect(cost).toBeLessThan(MAX_GROWTH * Math.max(previous, FLOOR_MS));
        previous = cost;
      }
    });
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
