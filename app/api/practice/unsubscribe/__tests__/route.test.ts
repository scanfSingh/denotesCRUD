/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logger: { info: jest.fn(), warn: jest.fn() } }));
const mockSet = jest.fn();
jest.mock("@/lib/dailyPractice/store", () => ({ setReminderPref: (...a: unknown[]) => mockSet(...a) }));

import { GET, POST } from "../route";
import { signUnsubscribeToken } from "@/lib/dailyPractice/unsubscribeToken";

const uid = "64b7f0c2a1b2c3d4e5f60718";
const saved = process.env.AUTH_SECRET;
const url = (t?: string) => `http://localhost/api/practice/unsubscribe${t === undefined ? "" : `?t=${encodeURIComponent(t)}`}`;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.AUTH_SECRET = "q".repeat(40);
  mockSet.mockResolvedValue(true);
});
afterAll(() => {
  if (saved === undefined) delete process.env.AUTH_SECRET;
  else process.env.AUTH_SECRET = saved;
});

describe("unsubscribe route", () => {
  it("GET with a valid token opts out without a session", async () => {
    const res = await GET(new Request(url(signUnsubscribeToken(uid)!)));
    expect(res.status).toBe(200);
    expect(mockSet).toHaveBeenCalledWith(uid, false);
    expect(await res.text()).not.toContain(uid);
  });
  it("POST with a valid token opts out", async () => {
    const res = await POST(new Request(url(signUnsubscribeToken(uid)!), { method: "POST" }));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(mockSet).toHaveBeenCalledWith(uid, false);
  });
  it("invalid, tampered, missing tokens give 400 and no write", async () => {
    const good = signUnsubscribeToken(uid)!;
    const tampered = `${good.split(".")[0]}.AAAA`;
    for (const t of [undefined, "", "junk", tampered]) {
      expect((await GET(new Request(url(t)))).status).toBe(400);
      expect((await POST(new Request(url(t), { method: "POST" }))).status).toBe(400);
    }
    expect(mockSet).not.toHaveBeenCalled();
  });
  it("500 when the write fails, without leaking details", async () => {
    mockSet.mockRejectedValueOnce(new Error("mongo secret"));
    const res = await POST(new Request(url(signUnsubscribeToken(uid)!), { method: "POST" }));
    expect(res.status).toBe(500);
    expect(JSON.stringify(await res.json())).not.toContain("mongo");
  });
});
