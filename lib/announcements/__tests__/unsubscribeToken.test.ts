/** @jest-environment node */
import { signAnnouncementUnsubscribeToken, verifyAnnouncementUnsubscribeToken } from "../unsubscribeToken";
import { signUnsubscribeToken } from "@/lib/dailyPractice/unsubscribeToken";

const ID = "a".repeat(24);
const OLD = { a: process.env.AUTH_SECRET, n: process.env.NEXTAUTH_SECRET };

afterEach(() => {
  process.env.AUTH_SECRET = OLD.a;
  process.env.NEXTAUTH_SECRET = OLD.n;
  if (OLD.a === undefined) delete process.env.AUTH_SECRET;
  if (OLD.n === undefined) delete process.env.NEXTAUTH_SECRET;
});

describe("announcement unsubscribe token", () => {
  beforeEach(() => {
    process.env.AUTH_SECRET = "s".repeat(40);
  });

  it("round-trips", () => {
    const t = signAnnouncementUnsubscribeToken(ID)!;
    expect(verifyAnnouncementUnsubscribeToken(t)).toBe(ID);
  });

  it("rejects a daily-practice token (purpose scoped), tampering and junk", () => {
    expect(verifyAnnouncementUnsubscribeToken(signUnsubscribeToken(ID))).toBeNull();
    const t = signAnnouncementUnsubscribeToken(ID)!;
    expect(verifyAnnouncementUnsubscribeToken(t.slice(0, -2) + "xx")).toBeNull();
    expect(verifyAnnouncementUnsubscribeToken(null)).toBeNull();
    expect(verifyAnnouncementUnsubscribeToken("a.b.c")).toBeNull();
    expect(signAnnouncementUnsubscribeToken("not-an-id")).toBeNull();
  });

  it("fails closed without a secret", () => {
    const t = signAnnouncementUnsubscribeToken(ID)!;
    delete process.env.AUTH_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    expect(signAnnouncementUnsubscribeToken(ID)).toBeNull();
    expect(verifyAnnouncementUnsubscribeToken(t)).toBeNull();
  });
});
