import { displayStreak, nextStreak } from "../streak";
import { istDayKey } from "../istDay";

describe("nextStreak", () => {
  it("starts at 1", () => {
    expect(nextStreak(null, "2026-12-05")).toEqual({ current: 1, best: 1, lastDay: "2026-12-05" });
  });
  it("increments on consecutive days and tracks best", () => {
    const a = nextStreak({ current: 2, best: 2, lastDay: "2026-12-04" }, "2026-12-05");
    expect(a).toEqual({ current: 3, best: 3, lastDay: "2026-12-05" });
  });
  it("resets current to 1 after a missed day but keeps best", () => {
    expect(nextStreak({ current: 5, best: 9, lastDay: "2026-12-03" }, "2026-12-05")).toEqual({
      current: 1,
      best: 9,
      lastDay: "2026-12-05",
    });
  });
  it("leaves the same day unchanged", () => {
    const prev = { current: 4, best: 6, lastDay: "2026-12-05" };
    expect(nextStreak(prev, "2026-12-05")).toEqual(prev);
  });
  it("uses IST boundaries (23:59 and 00:01 IST are consecutive days)", () => {
    const d1 = istDayKey(new Date("2026-12-05T18:29:00Z")); // 23:59 IST
    const d2 = istDayKey(new Date("2026-12-05T18:31:00Z")); // 00:01 IST next day
    expect(nextStreak({ current: 1, best: 1, lastDay: d1 }, d2).current).toBe(2);
  });
});

describe("displayStreak", () => {
  it("is 0 when no streak doc", () => {
    expect(displayStreak(null, "2026-12-05")).toEqual({ current: 0, best: 0 });
  });
  it("keeps current for today and yesterday", () => {
    expect(displayStreak({ current: 3, best: 5, lastDay: "2026-12-05" }, "2026-12-05").current).toBe(3);
    expect(displayStreak({ current: 3, best: 5, lastDay: "2026-12-04" }, "2026-12-05").current).toBe(3);
  });
  it("is 0 when the last answer is before yesterday, best kept", () => {
    expect(displayStreak({ current: 3, best: 5, lastDay: "2026-12-03" }, "2026-12-05")).toEqual({ current: 0, best: 5 });
  });
});
