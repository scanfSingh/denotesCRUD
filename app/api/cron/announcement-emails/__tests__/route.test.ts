/** @jest-environment node */
const run = jest.fn();
jest.mock("@/lib/announcements/send", () => ({ runAnnouncementEmails: (...a: unknown[]) => run(...a) }));
jest.mock("@/lib/logger", () => ({ logger: { info: jest.fn(), warn: jest.fn() }, logError: jest.fn() }));
import { featureFlags } from "@/lib/featureFlags";
import { GET } from "../route";

const req = (auth?: string) =>
  new Request("https://x.test/api/cron/announcement-emails", auth ? { headers: { authorization: auth } } : {});

beforeEach(() => {
  process.env.CRON_SECRET = "cron-secret";
  featureFlags.announcements.enabled = true;
  run.mockReset().mockResolvedValue({ ok: true, considered: 0, sent: 3, failed: 0 });
});

describe("announcement emails cron", () => {
  it("returns 401 without or with a wrong bearer, and never runs", async () => {
    expect((await GET(req())).status).toBe(401);
    expect((await GET(req("Bearer nope"))).status).toBe(401);
    expect(run).not.toHaveBeenCalled();
  });

  it("returns 401 when CRON_SECRET is unset", async () => {
    delete process.env.CRON_SECRET;
    expect((await GET(req("Bearer undefined"))).status).toBe(401);
  });

  it("runs the engine with a valid bearer", async () => {
    const res = await GET(req("Bearer cron-secret"));
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true, sent: 3 });
  });

  it("reports skipped when the master flag is off", async () => {
    featureFlags.announcements.enabled = false;
    const res = await GET(req("Bearer cron-secret"));
    expect(await res.json()).toMatchObject({ skipped: "flag-off" });
    expect(run).not.toHaveBeenCalled();
  });
});
