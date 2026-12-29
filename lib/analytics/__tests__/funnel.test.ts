/** @jest-environment node */
const connect = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: (...a: unknown[]) => connect(...a) } }));
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a), logWarn: jest.fn() }));
const flags = { analytics: { enabled: true } };
jest.mock("@/lib/featureFlags", () => ({ get featureFlags() { return flags; } }));

import { FAILED_FUNNEL, buildFunnel, conversion, loadFunnel } from "../funnel";

const NOW = new Date("2026-12-06T12:00:00Z");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86400000);

describe("conversion", () => {
  it("rounds, caps at 100 and returns null on zero denominators", () => {
    expect(conversion(1, 3)).toBe(33);
    expect(conversion(5, 2)).toBe(100);
    expect(conversion(1, 0)).toBeNull();
  });
});

describe("buildFunnel", () => {
  const input = {
    signup: [daysAgo(1), daysAgo(2), daysAgo(10), daysAgo(20)],
    cv_uploaded: [daysAgo(1), daysAgo(15)],
    interview_started: [daysAgo(1)],
    interview_completed: [] as Date[],
  };
  const f = buildFunnel(input, NOW);

  it("counts per window with conversions", () => {
    const [w7, w30] = f.windows;
    expect(w7.days).toBe(7);
    expect(w7.steps.map((s) => s.count)).toEqual([2, 1, 1, 0]);
    expect(w7.steps[1]).toMatchObject({ fromPrevious: 50, fromSignup: 50 });
    expect(w7.steps[2]).toMatchObject({ fromPrevious: 100, fromSignup: 50 });
    expect(w7.steps[3]).toMatchObject({ fromPrevious: 0, fromSignup: 0 });
    expect(w30.steps.map((s) => s.count)).toEqual([4, 2, 1, 0]);
  });
  it("is null with zero denominators and capped at 100", () => {
    const empty = buildFunnel({ signup: [], cv_uploaded: [daysAgo(1)], interview_started: [], interview_completed: [] }, NOW);
    expect(empty.windows[0].steps[1]).toMatchObject({ count: 1, fromPrevious: null, fromSignup: null });
    expect(empty.windows[0].steps[2].fromPrevious).toBe(0);
    const over = buildFunnel({ signup: [daysAgo(1)], cv_uploaded: [daysAgo(1), daysAgo(2), daysAgo(3)], interview_started: [], interview_completed: [] }, NOW);
    expect(over.windows[0].steps[1].fromSignup).toBe(100);
  });
});

describe("loadFunnel", () => {
  it("derives interview steps from sessions (completed, not ended without answers)", async () => {
    const pipelines: unknown[][] = [];
    const db = {
      collection: (name: string) => ({
        find: () => ({ toArray: async () => (name === "users" ? [{ createdAt: daysAgo(1) }] : [{ createdAt: daysAgo(1) }]) }),
        aggregate: (p: unknown[]) => {
          pipelines.push(p);
          return { toArray: async () => [{ first: daysAgo(1) }] };
        },
      }),
    };
    connect.mockResolvedValue({ db: () => db });
    flags.analytics.enabled = true;
    const f = await loadFunnel(NOW);
    expect(f.enabled).toBe(true);
    expect(f.windows[0].steps.map((s) => s.count)).toEqual([1, 1, 1, 1]);
    const completedMatch = JSON.stringify(pipelines[1][0]);
    expect(completedMatch).toContain('"status":"completed"');
    expect(completedMatch).toContain("endedWithoutAnswers");
  });
  it("returns the disabled view without touching Mongo when off", async () => {
    flags.analytics.enabled = false;
    connect.mockClear();
    expect(await loadFunnel(NOW)).toEqual({ enabled: false, windows: [] });
    expect(connect).not.toHaveBeenCalled();
    flags.analytics.enabled = true;
  });
  describe("reads", () => {
    const READS = ["users", "analyticsEvents", "started", "completed"];
    /** Every read finds nothing, except the named one, which fails. */
    const dbWith = (failing?: string) => ({
      collection: (name: string) => {
        const rows = (read: string) => ({
          toArray: async () => {
            if (read === failing) throw new Error("down");
            return [];
          },
        });
        return {
          find: () => rows(name),
          aggregate: (p: unknown[]) => rows(JSON.stringify(p[0]).includes("completed") ? "completed" : "started"),
        };
      },
    });
    beforeEach(() => {
      mockLogError.mockClear();
      connect.mockReset();
    });

    it("AC-4.4 no activity gives zeros and is not failed", async () => {
      connect.mockResolvedValue({ db: () => dbWith() });
      const f = await loadFunnel(NOW);
      expect(f).not.toHaveProperty("failed");
      expect(f.windows.map((w) => w.steps.map((s) => s.count))).toEqual([[0, 0, 0, 0], [0, 0, 0, 0]]);
      expect(mockLogError).not.toHaveBeenCalled();
    });

    it.each(READS)("AC-4.3 is failed and logged once when only this read fails: %s", async (read) => {
      connect.mockResolvedValue({ db: () => dbWith(read) });
      expect(await loadFunnel(NOW)).toEqual({ enabled: true, windows: [], failed: true });
      expect(mockLogError.mock.calls).toEqual([
        ["lib/analytics/funnel", expect.objectContaining({ message: "down" }), { operation: "loadFunnel" }],
      ]);
    });

    it("AC-4.3 never throws when Mongo fails", async () => {
      connect.mockRejectedValue(new Error("down"));
      expect(await loadFunnel(NOW)).toEqual(FAILED_FUNNEL);
      expect(mockLogError).toHaveBeenCalledTimes(1);
    });
  });
});
