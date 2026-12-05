import { addIstDays, diffIstDays, istDayKey } from "../istDay";

describe("istDay", () => {
  it("flips the day at 18:30 UTC, not UTC midnight", () => {
    expect(istDayKey(new Date("2026-12-05T18:29:59Z"))).toBe("2026-12-05");
    expect(istDayKey(new Date("2026-12-05T18:30:00Z"))).toBe("2026-12-06");
    expect(istDayKey(new Date("2026-12-05T00:00:00Z"))).toBe("2026-12-05");
  });
  it("adds and diffs days across month and year ends", () => {
    expect(addIstDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addIstDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(diffIstDays("2026-12-25", "2027-01-01")).toBe(7);
    expect(diffIstDays("2026-12-05", "2026-12-03")).toBe(-2);
  });
});
