import { getAdminEmails, isAdminEmail, isEnvAdminUser, adminEmailQuery } from "../adminEmails";

const original = process.env.ADMIN_EMAIL;
afterEach(() => {
  if (original === undefined) delete process.env.ADMIN_EMAIL;
  else process.env.ADMIN_EMAIL = original;
});
const setEnv = (v: string | undefined) => {
  if (v === undefined) delete process.env.ADMIN_EMAIL;
  else process.env.ADMIN_EMAIL = v;
};

describe("getAdminEmails", () => {
  it.each([undefined, "", "  ", ",", ",,", "nope", "nope, also-no"])("returns [] for %p", (v) => {
    setEnv(v);
    expect(getAdminEmails()).toEqual([]);
    expect(isAdminEmail("admin@example.com")).toBe(false);
  });

  it("trims, lowercases, drops invalid entries and dedupes", () => {
    setEnv(" A@x.com , b@y.com ");
    expect(getAdminEmails()).toEqual(["a@x.com", "b@y.com"]);
    setEnv("a@x.com, bad, A@X.com,,b@y.com");
    expect(getAdminEmails()).toEqual(["a@x.com", "b@y.com"]);
  });

  it("reads the env lazily on every call", () => {
    setEnv("a@x.com");
    expect(isAdminEmail("a@x.com")).toBe(true);
    setEnv("b@x.com");
    expect(isAdminEmail("a@x.com")).toBe(false);
    expect(isAdminEmail("b@x.com")).toBe(true);
  });
});

describe("isAdminEmail", () => {
  it("is case-insensitive both ways and rejects non-strings", () => {
    setEnv("boss@env-admin.com");
    expect(isAdminEmail("Boss@Env-Admin.com")).toBe(true);
    expect(isAdminEmail("  boss@env-admin.com ")).toBe(true);
    setEnv("Boss@Env-Admin.com");
    expect(isAdminEmail("boss@env-admin.com")).toBe(true);
    expect(isAdminEmail(undefined)).toBe(false);
    expect(isAdminEmail(null)).toBe(false);
    expect(isAdminEmail(42)).toBe(false);
  });
});

describe("isEnvAdminUser", () => {
  it("requires emailVerified === true", () => {
    setEnv("a@x.com");
    expect(isEnvAdminUser({ email: "A@x.com", emailVerified: true })).toBe(true);
    expect(isEnvAdminUser({ email: "a@x.com", emailVerified: false })).toBe(false);
    expect(isEnvAdminUser({ email: "a@x.com" })).toBe(false);
    expect(isEnvAdminUser({ email: "a@x.com", emailVerified: "true" })).toBe(false);
    expect(isEnvAdminUser({ email: "z@x.com", emailVerified: true })).toBe(false);
    expect(isEnvAdminUser({ emailVerified: true })).toBe(false);
    expect(isEnvAdminUser(null)).toBe(false);
  });
});

describe("adminEmailQuery", () => {
  it("is empty when no list", () => {
    setEnv(undefined);
    expect(adminEmailQuery()).toEqual([]);
  });

  it("matches case variants exactly and escapes metacharacters", () => {
    setEnv("a+b@x.com");
    const [re] = adminEmailQuery();
    expect(re.test("A+B@X.com")).toBe(true);
    expect(re.test("aab@x.com")).toBe(false);
    expect(re.test("a+b@xzcom")).toBe(false);
    expect(re.test("xa+b@x.com")).toBe(false);
    expect(re.test("a+b@x.com.evil")).toBe(false);
  });
});
