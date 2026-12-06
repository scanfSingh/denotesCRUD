/** @jest-environment node */
const setFeatureEmailPref = jest.fn().mockResolvedValue(true);
jest.mock("@/lib/announcements/store", () => ({ setFeatureEmailPref: (...a: unknown[]) => setFeatureEmailPref(...a) }));
jest.mock("@/lib/logger", () => ({ logger: { info: jest.fn(), warn: jest.fn() }, logError: jest.fn() }));

import { GET, POST } from "../route";
import { signAnnouncementUnsubscribeToken } from "@/lib/announcements/unsubscribeToken";
import { signUnsubscribeToken } from "@/lib/dailyPractice/unsubscribeToken";

const ID = "a".repeat(24);
const req = (t?: string, method = "GET") =>
  new Request(`https://x.test/api/announcements/unsubscribe${t === undefined ? "" : `?t=${encodeURIComponent(t)}`}`, { method });

beforeEach(() => {
  process.env.AUTH_SECRET = "s".repeat(40);
  setFeatureEmailPref.mockClear();
});

describe("announcements unsubscribe route", () => {
  it("a valid token opts the user out and shows a confirmation", async () => {
    const res = await GET(req(signAnnouncementUnsubscribeToken(ID)!));
    expect(res.status).toBe(200);
    expect(await res.text()).toContain("unsubscribed");
    expect(setFeatureEmailPref).toHaveBeenCalledWith(ID, false);
  });

  it("one-click POST works", async () => {
    const res = await POST(req(signAnnouncementUnsubscribeToken(ID)!, "POST"));
    expect(res.status).toBe(200);
    expect(setFeatureEmailPref).toHaveBeenCalledWith(ID, false);
  });

  it.each([undefined, "garbage"])("missing or invalid token (%s) returns 400 and writes nothing", async (t) => {
    expect((await GET(req(t))).status).toBe(400);
    expect((await POST(req(t, "POST"))).status).toBe(400);
    expect(setFeatureEmailPref).not.toHaveBeenCalled();
  });

  it("rejects a daily-practice token", async () => {
    expect((await GET(req(signUnsubscribeToken(ID)!))).status).toBe(400);
    expect(setFeatureEmailPref).not.toHaveBeenCalled();
  });

  it("fails closed without a secret", async () => {
    const t = signAnnouncementUnsubscribeToken(ID)!;
    delete process.env.AUTH_SECRET;
    delete process.env.NEXTAUTH_SECRET;
    expect((await GET(req(t))).status).toBe(400);
  });
});
