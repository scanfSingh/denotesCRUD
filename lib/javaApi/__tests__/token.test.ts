/** @jest-environment node */
import { createHmac } from "node:crypto";
import { signServiceToken } from "../token";

const SECRET = "dummy-secret-dummy-secret-dummy-secret-0000";
const UID = "507f1f77bcf86cd799439011";
const dec = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString());

describe("signServiceToken", () => {
  const now = 1_700_000_000_000;
  it("builds an HS256 JWT with expected claims and 60s ttl", () => {
    const [h, p, s] = signServiceToken(UID, SECRET, now).split(".");
    expect(dec(h)).toEqual({ alg: "HS256", typ: "JWT" });
    const c = dec(p);
    expect(c).toMatchObject({ iss: "denotes-web", aud: "denotes-java-api", sub: UID, iat: 1_700_000_000 });
    expect(c.exp).toBe(c.iat + 60);
    expect(typeof c.jti).toBe("string");
    const expected = createHmac("sha256", SECRET).update(`${h}.${p}`).digest("base64url");
    expect(s).toBe(expected);
  });
  it("does not verify with another secret", () => {
    const [h, p, s] = signServiceToken(UID, SECRET, now).split(".");
    const other = createHmac("sha256", "another-secret-another-secret-00000").update(`${h}.${p}`).digest("base64url");
    expect(s).not.toBe(other);
  });
  it("uses a unique jti per token", () => {
    const a = dec(signServiceToken(UID, SECRET, now).split(".")[1]).jti;
    const b = dec(signServiceToken(UID, SECRET, now).split(".")[1]).jti;
    expect(a).not.toBe(b);
  });
  it("does not read AUTH_SECRET", () => {
    process.env.AUTH_SECRET = "auth-secret-auth-secret-auth-secret-1";
    const [h, p, s] = signServiceToken(UID, SECRET, now).split(".");
    const withAuth = createHmac("sha256", process.env.AUTH_SECRET).update(`${h}.${p}`).digest("base64url");
    expect(s).not.toBe(withAuth);
    delete process.env.AUTH_SECRET;
  });
});
