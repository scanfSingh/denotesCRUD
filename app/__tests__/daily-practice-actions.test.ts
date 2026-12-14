/** @jest-environment node */
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn(), isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { dailyPractice: { enabled: true, reminders: true } } }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({ getLatestSessionRole: jest.fn() }));
jest.mock("@/lib/dailyPractice/scorer", () => ({ scorePracticeAnswer: jest.fn() }));
jest.mock("@/lib/dailyPractice/store", () => ({
  assignPracticeDay: jest.fn(),
  completePracticeDay: jest.fn(),
  getPracticeDay: jest.fn(),
  getReminderPref: jest.fn(),
  getStreakDoc: jest.fn(),
  listTopicTitles: jest.fn(),
  setReminderPref: jest.fn(),
}));
jest.mock("@/lib/aiLimits/guard", () => {
  const actual = jest.requireActual("@/lib/aiLimits/guard");
  return { ...actual, enforceAiUse: jest.fn() };
});

import * as actionsMod from "../actions";
import * as cv from "@/lib/jobReady/cvTopicStore";
import * as sessions from "@/lib/interview/store";
import * as store from "@/lib/dailyPractice/store";
import { scorePracticeAnswer } from "@/lib/dailyPractice/scorer";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { featureFlags } from "@/lib/featureFlags";
import {
  getPracticeReminderPref,
  getTodayPractice,
  setPracticeReminderPref,
  submitDailyPractice,
} from "../daily-practice-actions";

const uid = "64b7f0c2a1b2c3d4e5f60718";
const m = (f: unknown) => f as jest.Mock;
const answer = "a".repeat(40);

const assigned = { userId: uid, day: "2026-12-05", topic: "Redis", question: "Explain Redis", status: "assigned" };
const completed = { ...assigned, status: "completed", score: 7, feedback: "Good." };

beforeEach(() => {
  jest.resetAllMocks();
  (featureFlags as unknown as { dailyPractice: { enabled: boolean } }).dailyPractice.enabled = true;
  m(actionsMod.getCurrentUserId).mockResolvedValue(uid);
  m(store.listTopicTitles).mockResolvedValue(["Redis"]);
  m(cv.listCvTopicsForMatching).mockResolvedValue([]);
  m(sessions.getLatestSessionRole).mockResolvedValue(null);
  m(store.getStreakDoc).mockResolvedValue(null);
  m(store.getPracticeDay).mockResolvedValue(assigned);
  m(enforceAiUse).mockResolvedValue({ exempt: true });
  m(scorePracticeAnswer).mockResolvedValue({ score: 7, feedback: "Good." });
  m(store.completePracticeDay).mockResolvedValue({ doc: completed, streak: { current: 1, best: 1, lastDay: "2026-12-05" } });
});

describe("getTodayPractice", () => {
  it("returns null when the flag is off or signed out", async () => {
    (featureFlags as unknown as { dailyPractice: { enabled: boolean } }).dailyPractice.enabled = false;
    expect(await getTodayPractice()).toBeNull();
    (featureFlags as unknown as { dailyPractice: { enabled: boolean } }).dailyPractice.enabled = true;
    m(actionsMod.getCurrentUserId).mockResolvedValue(null);
    expect(await getTodayPractice()).toBeNull();
  });
  it("assigns on first view and returns the stored one afterwards", async () => {
    m(store.getPracticeDay).mockResolvedValueOnce(null);
    m(store.assignPracticeDay).mockResolvedValue(assigned);
    const v = await getTodayPractice();
    expect(store.assignPracticeDay).toHaveBeenCalledWith(uid, expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/), expect.objectContaining({ topic: "Redis" }));
    expect(v).toMatchObject({ question: "Explain Redis", status: "assigned", current: 0, best: 0 });
    await getTodayPractice();
    expect(store.assignPracticeDay).toHaveBeenCalledTimes(1);
  });
});

describe("getTodayPractice loader efficiency", () => {
  it("starts the day and streak reads together, before either resolves", async () => {
    let releaseDay!: (v: unknown) => void;
    m(store.getPracticeDay).mockReturnValue(new Promise((r) => (releaseDay = r)));
    const p = getTodayPractice();
    await new Promise((r) => setTimeout(r, 0));
    expect(store.getStreakDoc).toHaveBeenCalledTimes(1);
    releaseDay(assigned);
    expect(await p).toMatchObject({ question: "Explain Redis" });
  });

  it("first view reads titles and the latest role only, and picks the same question as full topics would", async () => {
    m(store.getPracticeDay).mockResolvedValueOnce(null);
    m(store.assignPracticeDay).mockResolvedValue(assigned);
    m(sessions.getLatestSessionRole).mockResolvedValue("Backend Engineer");
    m(store.listTopicTitles).mockResolvedValue(["Redis", "Kafka"]);
    await getTodayPractice();
    expect(store.listTopicTitles).toHaveBeenCalledWith(uid);
    expect(sessions.getLatestSessionRole).toHaveBeenCalledWith(uid);
    const first = m(store.assignPracticeDay).mock.calls[0][2];
    // Titles arrive in a different order (as the unsorted find would); the pick must not change.
    m(store.getPracticeDay).mockResolvedValueOnce(null);
    m(store.listTopicTitles).mockResolvedValue(["Kafka", "Redis"]);
    await getTodayPractice();
    expect(m(store.assignPracticeDay).mock.calls[1][2]).toEqual(first);
  });
});

describe("submitDailyPractice", () => {
  it("rejects short and long answers before any AI call", async () => {
    expect((await submitDailyPractice("short")).success).toBe(false);
    expect((await submitDailyPractice("a".repeat(2001))).success).toBe(false);
    expect(enforceAiUse).not.toHaveBeenCalled();
  });
  it("guards, scores, completes and returns the result", async () => {
    const r = await submitDailyPractice(answer);
    expect(enforceAiUse).toHaveBeenCalledWith(uid, "interview");
    expect(m(enforceAiUse).mock.invocationCallOrder[0]).toBeLessThan(m(scorePracticeAnswer).mock.invocationCallOrder[0]);
    expect(r).toMatchObject({ success: true, view: { status: "completed", score: 7, feedback: "Good." } });
  });
  it("returns the stored result on a repeat with no AI call", async () => {
    m(store.getPracticeDay).mockResolvedValue(completed);
    const r = await submitDailyPractice(answer);
    expect(r).toMatchObject({ success: true, view: { status: "completed", score: 7 } });
    expect(enforceAiUse).not.toHaveBeenCalled();
    expect(scorePracticeAnswer).not.toHaveBeenCalled();
    expect(store.completePracticeDay).not.toHaveBeenCalled();
  });
  it("maps AI limit and budget errors and leaves the day assigned", async () => {
    m(enforceAiUse).mockRejectedValueOnce(new AiLimitError("interview", 5, new Date()));
    expect(await submitDailyPractice(answer)).toMatchObject({ success: false, code: "AI_LIMIT_REACHED" });
    m(enforceAiUse).mockRejectedValueOnce(new AiBudgetError());
    expect(await submitDailyPractice(answer)).toMatchObject({ success: false, code: expect.any(String) });
    expect(scorePracticeAnswer).not.toHaveBeenCalled();
    expect(store.completePracticeDay).not.toHaveBeenCalled();
  });
  it("a scoring failure leaves the day unanswered", async () => {
    m(scorePracticeAnswer).mockRejectedValueOnce(new Error("provider down"));
    const r = await submitDailyPractice(answer);
    expect(r.success).toBe(false);
    expect(store.completePracticeDay).not.toHaveBeenCalled();
  });
  it("requires a session", async () => {
    m(actionsMod.getCurrentUserId).mockResolvedValue(null);
    expect((await submitDailyPractice(answer)).success).toBe(false);
    expect(enforceAiUse).not.toHaveBeenCalled();
  });
  it("a lost race returns the stored result", async () => {
    m(store.completePracticeDay).mockResolvedValue(null);
    m(store.getPracticeDay).mockResolvedValueOnce(assigned).mockResolvedValueOnce(completed);
    expect(await submitDailyPractice(answer)).toMatchObject({ success: true, view: { status: "completed" } });
  });
});

describe("reminder pref actions", () => {
  it("get defaults to enabled when signed out; set requires a session and a boolean", async () => {
    m(actionsMod.getCurrentUserId).mockResolvedValue(null);
    expect(await getPracticeReminderPref()).toEqual({ enabled: true });
    expect(await setPracticeReminderPref(false)).toEqual({ success: false });
    m(actionsMod.getCurrentUserId).mockResolvedValue(uid);
    m(store.setReminderPref).mockResolvedValue(true);
    expect(await setPracticeReminderPref(false)).toEqual({ success: true });
    expect(store.setReminderPref).toHaveBeenCalledWith(uid, false);
    expect(await setPracticeReminderPref("no" as unknown as boolean)).toEqual({ success: false });
    m(store.getReminderPref).mockResolvedValue(false);
    expect(await getPracticeReminderPref()).toEqual({ enabled: false });
  });
});
