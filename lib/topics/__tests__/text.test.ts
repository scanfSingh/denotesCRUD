import { formatTopicDate } from "@/lib/topics/text";

describe("formatTopicDate", () => {
  it("returns null for missing or invalid values", () => {
    expect(formatTopicDate(undefined)).toBeNull();
    expect(formatTopicDate(null)).toBeNull();
    expect(formatTopicDate("")).toBeNull();
    expect(formatTopicDate("nonsense")).toBeNull();
  });

  it("formats a Date and an ISO string the same way", () => {
    const d = new Date("2024-01-02T12:00:00Z");
    expect(formatTopicDate(d)).toBe(d.toLocaleDateString());
    expect(formatTopicDate(d.toISOString())).toBe(d.toLocaleDateString());
  });

  it("includes the time on request", () => {
    const d = new Date("2024-01-02T12:00:00Z");
    expect(formatTopicDate(d, { time: true })).toBe(d.toLocaleString());
  });
});
