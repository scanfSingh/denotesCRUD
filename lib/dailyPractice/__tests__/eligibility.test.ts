import { getReminderCap, isReminderEligible, type ReminderCandidate } from "../eligibility";

const today = "2026-12-20";
const ok: ReminderCandidate = {
  emailVerified: true,
  lastDay: "2026-12-19",
  completedToday: false,
  recentReminderCount: 0,
};

describe("isReminderEligible", () => {
  it("accepts a lapsed, verified, opted-in user", () => {
    expect(isReminderEligible(ok, today)).toBe(true);
    expect(isReminderEligible({ ...ok, dailyPracticeReminders: true }, today)).toBe(true);
  });
  it("requires emailVerified strictly true", () => {
    for (const v of [false, undefined, "true", 1, new Date()]) {
      expect(isReminderEligible({ ...ok, emailVerified: v }, today)).toBe(false);
    }
  });
  it("excludes opted-out, practised today, and never-practised", () => {
    expect(isReminderEligible({ ...ok, dailyPracticeReminders: false }, today)).toBe(false);
    expect(isReminderEligible({ ...ok, completedToday: true }, today)).toBe(false);
    expect(isReminderEligible({ ...ok, lastDay: null }, today)).toBe(false);
    expect(isReminderEligible({ ...ok, lastDay: today }, today)).toBe(false);
  });
  it("includes lastDay 14 days ago and excludes 15", () => {
    expect(isReminderEligible({ ...ok, lastDay: "2026-12-06" }, today)).toBe(true);
    expect(isReminderEligible({ ...ok, lastDay: "2026-12-05" }, today)).toBe(false);
  });
  it("excludes users with 3 reminders in the last 7 days", () => {
    expect(isReminderEligible({ ...ok, recentReminderCount: 2 }, today)).toBe(true);
    expect(isReminderEligible({ ...ok, recentReminderCount: 3 }, today)).toBe(false);
  });
});

describe("getReminderCap", () => {
  it("defaults and clamps", () => {
    expect(getReminderCap(undefined)).toBe(200);
    expect(getReminderCap("abc")).toBe(200);
    expect(getReminderCap("0")).toBe(1);
    expect(getReminderCap("99999")).toBe(1000);
    expect(getReminderCap("50")).toBe(50);
  });
});
