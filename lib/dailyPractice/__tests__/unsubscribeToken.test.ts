/** @jest-environment node */
import { signUnsubscribeToken, verifyUnsubscribeToken } from "../unsubscribeToken";

const uid = "64b7f0c2a1b2c3d4e5f60718";
const saved = { a: process.env.AUTH_SECRET, n: process.env.NEXTAUTH_SECRET };

beforeEach(() => {
  process.env.AUTH_SECRET = "x".repeat(40);
  delete process.env.NEXTAUTH_SECRET;
});
afterAll(() => {
  if (saved.a === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = saved.a;
  if (saved.n !== undefined) process.env.NEXTAUTH_SECRET = saved.n;
});

describe("unsubscribe token", () => {
  it("round-trips", () => {
    const t = signUnsubscribeToken(uid)!;
    expect(verifyUnsubscribeToken(t)).toBe(uid);
  });
  it("rejects a flipped signature, altered userId, malformed and empty input", () => {
    const t = signUnsubscribeToken(uid)!;
    const [u, s] = t.split(".");
    const flipped = `${u}.${s.slice(0, -2)}${s.endsWith("AA") ? "BB" : "AA"}`;
    expect(verifyUnsubscribeToken(flipped)).toBeNull();
    const otherUser = Buffer.from("64b7f0c2a1b2c3d4e5f60719").toString("base64url");
    expect(verifyUnsubscribeToken(`${otherUser}.${s}`)).toBeNull();
    for (const bad of ["", "abc", "a.b.c", ".", `${u}.`, null, undefined, 42, "x".repeat(300)]) {
      expect(verifyUnsubscribeToken(bad)).toBeNull();
    }
  });
  it("fails closed without a secret", () => {
    const t = signUnsubscribeToken(uid)!;
    delete process.env.AUTH_SECRET;
    expect(signUnsubscribeToken(uid)).toBeNull();
    expect(verifyUnsubscribeToken(t)).toBeNull();
  });
  it("does not sign non-ObjectId ids", () => {
    expect(signUnsubscribeToken("nope")).toBeNull();
  });
  it("a token signed with another secret fails", () => {
    const t = signUnsubscribeToken(uid)!;
    process.env.AUTH_SECRET = "y".repeat(40);
    expect(verifyUnsubscribeToken(t)).toBeNull();
  });
});
