/** @jest-environment node */
import { emailStatusLabel, formatBadge, formatShortDate, readPercent } from "../format";

describe("format", () => {
  it("formatBadge hides 0 and caps at 9+", () => {
    expect(formatBadge(0)).toBe("");
    expect(formatBadge(3)).toBe("3");
    expect(formatBadge(9)).toBe("9");
    expect(formatBadge(12)).toBe("9+");
  });

  it("formatShortDate is relative within a week, then short", () => {
    const now = new Date("2026-12-06T10:00:00Z");
    expect(formatShortDate("2026-12-06T01:00:00Z", now)).toBe("Today");
    expect(formatShortDate("2026-12-05T23:00:00Z", now)).toBe("Yesterday");
    expect(formatShortDate("2026-12-03T12:00:00Z", now)).toBe("3 days ago");
    expect(formatShortDate("2026-11-20T12:00:00Z", now)).toBe("20 Nov");
  });

  it("emailStatusLabel", () => {
    expect(emailStatusLabel("sent", 398, 400)).toBe("Sent 398");
    expect(emailStatusLabel("none", 0, 0)).toBe("In-app only");
    expect(emailStatusLabel("skipped_flag_off", 0, 0)).toBe("In-app only");
    expect(emailStatusLabel("skipped_not_configured", 0, 0)).toBe("Email skipped: not configured");
    expect(emailStatusLabel("queued", 0, 10)).toBe("Queued");
    expect(emailStatusLabel("partial", 5, 12)).toBe("Partial 5 of 12");
  });

  it("readPercent", () => {
    expect(readPercent(5, 20)).toBe(25);
    expect(readPercent(1, 0)).toBe(0);
  });
});
