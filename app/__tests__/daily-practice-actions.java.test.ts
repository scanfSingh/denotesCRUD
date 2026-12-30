/** @jest-environment node */
jest.mock("../actions", () => ({
  getCurrentUserId: jest.fn(),
  isCurrentUserAdmin: jest.fn(),
  getTopics: jest.fn(),
  getSubjects: jest.fn(),
  getTasks: jest.fn(),
  getSharedTopics: jest.fn(),
}));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { dailyPractice: { enabled: true, reminders: true } } }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({ getLatestSessionRole: jest.fn() }));
jest.mock("@/lib/dailyPractice/scorer", () => ({ scorePracticeAnswer: jest.fn() }));
jest.mock("@/lib/analytics/events", () => ({ trackEvent: jest.fn() }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/dailyPractice/store", () => ({
  assignPracticeDay: jest.fn(),
  completePracticeDay: jest.fn(),
  ensureDailyPracticeIndexes: jest.fn(),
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
// getHomeDashboard's other sections are not under test.
jest.mock("@/app/interview-progress-actions", () => ({ getMyInterviewProgress: jest.fn() }));
jest.mock("@/app/interview-learning-plan-actions", () => ({ getMyLearningPlan: jest.fn() }));
jest.mock("@/app/job-ready-actions", () => ({ getJobReadyState: jest.fn(), getReadinessSummary: jest.fn() }));

import * as actionsMod from "../actions";
import * as cv from "@/lib/jobReady/cvTopicStore";
import * as sessions from "@/lib/interview/store";
import * as store from "@/lib/dailyPractice/store";
import { revalidatePath } from "next/cache";
import { logError } from "@/lib/logger";
import { trackEvent } from "@/lib/analytics/events";
import { scorePracticeAnswer } from "@/lib/dailyPractice/scorer";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { featureFlags } from "@/lib/featureFlags";
import { istDayKey } from "@/lib/dailyPractice/istDay";
import { getTodayPractice, submitDailyPractice } from "../daily-practice-actions";
import { getHomeDashboard } from "../home-actions";

const UID = "64b7f0c2a1b2c3d4e5f60718";
const SECRET = "dummy-secret-dummy-secret-dummy-secret-0000";
const m = (f: unknown) => f as jest.Mock;
const ANSWER = "a".repeat(40);
const fetchMock = jest.fn();
const resp = (status: number, body?: unknown) => ({
  status,
  ok: status >= 200 && status < 300,
  json: async () => {
    if (body === undefined) throw new Error("none");
    return body;
  },
});
const KEYS = ["JAVA_API_DAILY_PRACTICE", "JAVA_API_TOPICS", "JAVA_API_NOTES", "JAVA_API_URL", "JAVA_API_SECRET", "JAVA_API_TIMEOUT_MS"];
const on = () => Object.assign(process.env, { JAVA_API_DAILY_PRACTICE: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
const off = () => KEYS.forEach((k) => delete process.env[k]);

const today = () => istDayKey();
const assignedJson = () => ({ day: today(), topic: "Redis", question: "Explain Redis", status: "assigned" });
const completedJson = () => ({ ...assignedJson(), status: "completed", score: 7, feedback: "Good." });
const streakJson = { current: 2, best: 4, lastDay: "" };
const mongoAssigned = () => ({ userId: UID, ...assignedJson() });
const mongoCompleted = () => ({ userId: UID, ...completedJson() });
const flag = (v: boolean) => ((featureFlags as unknown as { dailyPractice: { enabled: boolean } }).dailyPractice.enabled = v);
const urls = () => fetchMock.mock.calls.map((c) => `${c[1].method} ${String(c[0]).replace("https://x.example", "")}`);

beforeEach(() => {
  jest.resetAllMocks();
  (global as unknown as { fetch: unknown }).fetch = fetchMock;
  flag(true);
  off();
  m(actionsMod.getCurrentUserId).mockResolvedValue(UID);
  m(store.listTopicTitles).mockResolvedValue(["Redis"]);
  m(cv.listCvTopicsForMatching).mockResolvedValue([]);
  m(sessions.getLatestSessionRole).mockResolvedValue(null);
  m(store.getStreakDoc).mockResolvedValue(null);
  m(store.getPracticeDay).mockResolvedValue(mongoAssigned());
  m(store.assignPracticeDay).mockResolvedValue(mongoAssigned());
  m(store.ensureDailyPracticeIndexes).mockResolvedValue(undefined);
  m(enforceAiUse).mockResolvedValue({ exempt: true });
  m(scorePracticeAnswer).mockResolvedValue({ score: 7, feedback: "Good." });
  m(store.completePracticeDay).mockResolvedValue({ doc: mongoCompleted(), streak: { current: 1, best: 1, lastDay: today() } });
});
afterAll(off);

describe("switch off", () => {
  it.each([undefined, "1", "false"])("never calls fetch (switch=%s)", async (v) => {
    Object.assign(process.env, { JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
    if (v !== undefined) process.env.JAVA_API_DAILY_PRACTICE = v;
    expect(await getTodayPractice()).toMatchObject({ question: "Explain Redis", status: "assigned" });
    expect(await submitDailyPractice(ANSWER)).toMatchObject({ success: true });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(store.ensureDailyPracticeIndexes).not.toHaveBeenCalled();
    expect(store.completePracticeDay).toHaveBeenCalled();
  });

  it("topics and notes switches alone do not route daily practice", async () => {
    Object.assign(process.env, { JAVA_API_TOPICS: "true", JAVA_API_NOTES: "true", JAVA_API_URL: "https://x.example", JAVA_API_SECRET: SECRET });
    await getTodayPractice();
    await submitDailyPractice(ANSWER);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("invalid config uses Mongo and logs one config warning", async () => {
    const { logger } = jest.requireMock("@/lib/logger");
    Object.assign(process.env, { JAVA_API_DAILY_PRACTICE: "true", JAVA_API_URL: "nope", JAVA_API_SECRET: "short" });
    expect(await getTodayPractice()).toMatchObject({ status: "assigned" });
    expect(fetchMock).not.toHaveBeenCalled();
    expect(logger.warn.mock.calls.filter((c: unknown[]) => String(c[1]).includes("JAVA_API_DAILY_PRACTICE")).length).toBeLessThanOrEqual(1);
    expect(logError).not.toHaveBeenCalled();
  });
});

describe("guards run before any Java call", () => {
  beforeEach(on);
  it("flag off and signed-out give the same results with zero fetches", async () => {
    flag(false);
    expect(await getTodayPractice()).toBeNull();
    expect(await submitDailyPractice(ANSWER)).toEqual({ success: false, error: "Daily practice is turned off." });
    flag(true);
    m(actionsMod.getCurrentUserId).mockResolvedValue(null);
    expect(await getTodayPractice()).toBeNull();
    expect(await submitDailyPractice(ANSWER)).toEqual({ success: false, error: "Please sign in." });
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("bad answer length is rejected before Java and the AI", async () => {
    expect((await submitDailyPractice("short")).success).toBe(false);
    expect((await submitDailyPractice("a".repeat(2001))).success).toBe(false);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(enforceAiUse).not.toHaveBeenCalled();
  });
});

describe("getTodayPractice via Java", () => {
  beforeEach(on);

  it("makes one authenticated open call and returns the same view as Mongo mode", async () => {
    fetchMock.mockResolvedValue(resp(200, { day: assignedJson(), streak: { ...streakJson, lastDay: today() } }));
    const view = await getTodayPractice();
    expect(urls()).toEqual([`POST /api/v1/daily-practice/days/${today()}/open`]);
    const auth: string = fetchMock.mock.calls[0][1].headers.Authorization;
    const [h, p] = auth.replace("Bearer ", "").split(".");
    expect(JSON.parse(Buffer.from(h, "base64url").toString()).alg).toBe("HS256");
    expect(JSON.parse(Buffer.from(p, "base64url").toString()).sub).toBe(UID);
    expect(view).toEqual({ day: today(), question: "Explain Redis", topic: "Redis", status: "assigned", current: 2, best: 4 });

    off();
    m(store.getStreakDoc).mockResolvedValue({ ...streakJson, lastDay: today() });
    expect(await getTodayPractice()).toEqual(view);
  });

  it("completed days carry score and feedback", async () => {
    fetchMock.mockResolvedValue(resp(200, { day: completedJson(), streak: null }));
    expect(await getTodayPractice()).toEqual({
      day: today(), question: "Explain Redis", topic: "Redis", status: "completed", score: 7, feedback: "Good.", current: 0, best: 0,
    });
  });

  it("ensures indexes (memoised helper) before the Java call, and its failure cannot fail the action", async () => {
    fetchMock.mockResolvedValue(resp(200, { day: assignedJson(), streak: null }));
    await getTodayPractice();
    expect(m(store.ensureDailyPracticeIndexes).mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[0]);
    // The real helper never rejects; even a rejecting stub is just a logged fallback, never an exception.
    m(store.ensureDailyPracticeIndexes).mockRejectedValue(new Error("x"));
    expect(await getTodayPractice()).toMatchObject({ status: "assigned" });
  });

  it("makes no revalidatePath call and touches no Mongo reads on success", async () => {
    fetchMock.mockResolvedValue(resp(200, { day: assignedJson(), streak: null }));
    await getTodayPractice();
    expect(revalidatePath).not.toHaveBeenCalled();
    expect(store.getPracticeDay).not.toHaveBeenCalled();
    expect(store.assignPracticeDay).not.toHaveBeenCalled();
  });

  const failures: [string, () => void][] = [
    ["network error", () => fetchMock.mockRejectedValue(new Error("down"))],
    ["5xx", () => fetchMock.mockResolvedValue(resp(503))],
    ["401", () => fetchMock.mockResolvedValue(resp(401))],
    ["403", () => fetchMock.mockResolvedValue(resp(403))],
    ["invalid JSON", () => fetchMock.mockResolvedValue(resp(200))],
    ["malformed body", () => fetchMock.mockResolvedValue(resp(200, { nope: true }))],
    ["unexpected 4xx", () => fetchMock.mockResolvedValue(resp(400, { error: "Invalid day" }))],
    ["route-missing 404", () => fetchMock.mockResolvedValue(resp(404, { error: "Not found" }))],
  ];
  it.each(failures)("falls back to the Mongo path on %s and logs", async (_n, arrange) => {
    arrange();
    expect(await getTodayPractice()).toMatchObject({ question: "Explain Redis", status: "assigned" });
    expect(store.getPracticeDay).toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith("action/getTodayPractice", expect.anything(), expect.objectContaining({ userId: UID }));
  });

  it("falls back on a timeout", async () => {
    process.env.JAVA_API_TIMEOUT_MS = "10";
    fetchMock.mockImplementation((_u: string, init: { signal: AbortSignal }) => new Promise((_r, rej) => init.signal.addEventListener("abort", () => rej(new Error("abort")))));
    expect(await getTodayPractice()).toMatchObject({ status: "assigned" });
  });
});

describe("submitDailyPractice via Java", () => {
  beforeEach(on);
  const getRes = (day = assignedJson(), streak: unknown = null) => resp(200, { day, streak });
  const completeRes = (won = true) => resp(200, { day: completedJson(), streak: { current: 3, best: 4, lastDay: today() }, won });

  it("orders Next-side steps, sends exactly {answer, score, feedback} once, and tracks the event", async () => {
    fetchMock.mockResolvedValueOnce(getRes()).mockResolvedValueOnce(completeRes());
    m(sessions.getLatestSessionRole).mockResolvedValue("SRE");
    const r = await submitDailyPractice(`  ${ANSWER}  `);
    expect(urls()).toEqual([`GET /api/v1/daily-practice/days/${today()}`, `POST /api/v1/daily-practice/days/${today()}/complete`]);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual({ answer: ANSWER, score: 7, feedback: "Good." });
    expect(scorePracticeAnswer).toHaveBeenCalledWith(
      { question: "Explain Redis", answer: ANSWER, topic: "Redis", role: "SRE" },
      { deadlineAt: expect.any(Number) }
    );
    expect(enforceAiUse).toHaveBeenCalledWith(UID, "interview");
    expect(m(enforceAiUse).mock.invocationCallOrder[0]).toBeLessThan(m(scorePracticeAnswer).mock.invocationCallOrder[0]);
    expect(m(scorePracticeAnswer).mock.invocationCallOrder[0]).toBeLessThan(fetchMock.mock.invocationCallOrder[1]);
    expect(r).toEqual({
      success: true,
      view: { day: today(), question: "Explain Redis", topic: "Redis", status: "completed", score: 7, feedback: "Good.", current: 3, best: 4 },
    });
    expect(trackEvent).toHaveBeenCalledTimes(1);
    expect(trackEvent).toHaveBeenCalledWith(UID, "daily_practice_answered");
    expect(store.completePracticeDay).not.toHaveBeenCalled();
    expect(store.getPracticeDay).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("matches the Mongo-mode view", async () => {
    fetchMock.mockResolvedValueOnce(getRes()).mockResolvedValueOnce(completeRes());
    const java = await submitDailyPractice(ANSWER);
    off();
    m(store.getStreakDoc).mockResolvedValue({ current: 3, best: 4, lastDay: today() });
    expect(await submitDailyPractice(ANSWER)).toEqual(java);
  });

  it("missing day -> 'Open today's question first.' with no AI call", async () => {
    fetchMock.mockResolvedValueOnce(resp(404, { error: "Day not found" }));
    expect(await submitDailyPractice(ANSWER)).toEqual({ success: false, error: "Open today's question first." });
    expect(enforceAiUse).not.toHaveBeenCalled();
    expect(store.getPracticeDay).not.toHaveBeenCalled();
  });

  it("already completed -> early return with the streak from the same response, no AI call", async () => {
    fetchMock.mockResolvedValueOnce(getRes(completedJson() as never, { current: 5, best: 6, lastDay: today() }));
    const r = await submitDailyPractice(ANSWER);
    expect(r).toMatchObject({ success: true, view: { status: "completed", score: 7, current: 5, best: 6 } });
    expect(enforceAiUse).not.toHaveBeenCalled();
    expect(scorePracticeAnswer).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it("lost race (won:false) returns the existing completed view and still tracks the event", async () => {
    fetchMock.mockResolvedValueOnce(getRes()).mockResolvedValueOnce(completeRes(false));
    expect(await submitDailyPractice(ANSWER)).toMatchObject({ success: true, view: { status: "completed" } });
    expect(trackEvent).toHaveBeenCalledTimes(1);
  });

  it("definite 404 on complete -> save error, no event", async () => {
    fetchMock.mockResolvedValueOnce(getRes()).mockResolvedValueOnce(resp(404, { error: "Day not found" }));
    expect(await submitDailyPractice(ANSWER)).toEqual({ success: false, error: "Could not save your answer. Please try again." });
    expect(trackEvent).not.toHaveBeenCalled();
  });

  const ambiguous: [string, () => unknown][] = [
    ["timeout/network", () => Promise.reject(new Error("abort"))],
    ["5xx", () => Promise.resolve(resp(502))],
    ["401", () => Promise.resolve(resp(401))],
    ["403", () => Promise.resolve(resp(403))],
    ["invalid JSON", () => Promise.resolve(resp(200))],
    ["route-missing 404", () => Promise.resolve(resp(404, { error: "Not found" }))],
  ];
  it.each(ambiguous)("writes never fall back or retry (%s)", async (_n, second) => {
    fetchMock.mockResolvedValueOnce(getRes()).mockImplementationOnce(second as () => Promise<unknown>);
    const r = await submitDailyPractice(ANSWER);
    expect(r).toEqual({ success: false, error: "Could not score your answer. Please try again." });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(store.completePracticeDay).not.toHaveBeenCalled();
    expect(trackEvent).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith("action/submitDailyPractice", expect.anything(), expect.objectContaining({ userId: UID }));
  });

  it("a user retry after an ambiguous failure sees the completed day and does not re-score", async () => {
    fetchMock.mockResolvedValueOnce(getRes()).mockRejectedValueOnce(new Error("lost"));
    await submitDailyPractice(ANSWER);
    m(scorePracticeAnswer).mockClear();
    fetchMock.mockResolvedValueOnce(getRes(completedJson() as never, { current: 1, best: 1, lastDay: today() }));
    expect(await submitDailyPractice(ANSWER)).toMatchObject({ success: true, view: { status: "completed" } });
    expect(scorePracticeAnswer).not.toHaveBeenCalled();
  });

  it("read failure falls back to Mongo for the whole submit", async () => {
    fetchMock.mockRejectedValueOnce(new Error("down"));
    expect(await submitDailyPractice(ANSWER)).toMatchObject({ success: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.completePracticeDay).toHaveBeenCalledTimes(1);
  });

  it("nothing-sent on complete (switch flipped off after the read) uses Mongo completion", async () => {
    fetchMock.mockResolvedValueOnce(getRes());
    m(scorePracticeAnswer).mockImplementationOnce(async () => {
      delete process.env.JAVA_API_DAILY_PRACTICE;
      return { score: 7, feedback: "Good." };
    });
    m(store.getStreakDoc).mockResolvedValue(null);
    expect(await submitDailyPractice(ANSWER)).toMatchObject({ success: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.completePracticeDay).toHaveBeenCalledTimes(1);
  });

  it("AI limit and budget errors still map and Java is never asked to complete", async () => {
    fetchMock.mockResolvedValue(getRes());
    m(enforceAiUse).mockRejectedValueOnce(new AiLimitError("interview", 3, new Date()));
    const a = await submitDailyPractice(ANSWER);
    expect(a.success).toBe(false);
    m(enforceAiUse).mockRejectedValueOnce(new AiBudgetError());
    const b = await submitDailyPractice(ANSWER);
    expect(b.success).toBe(false);
    expect(urls().every((u) => u.startsWith("GET "))).toBe(true);
    expect(trackEvent).not.toHaveBeenCalled();
  });

  it("scorer failure sends nothing to complete", async () => {
    fetchMock.mockResolvedValueOnce(getRes());
    m(scorePracticeAnswer).mockRejectedValueOnce(new Error("llm down"));
    expect(await submitDailyPractice(ANSWER)).toEqual({ success: false, error: "Could not score your answer. Please try again." });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("never logs the answer, feedback or token", async () => {
    fetchMock.mockResolvedValueOnce(getRes()).mockRejectedValueOnce(new Error("lost"));
    await submitDailyPractice(ANSWER);
    const logged = JSON.stringify(m(logError).mock.calls);
    expect(logged).not.toContain(ANSWER);
    expect(logged).not.toContain("Bearer");
    expect(logged).not.toContain(SECRET);
  });
});

describe("getHomeDashboard dailyPractice section", () => {
  const req = { topics: false, tasks: false, shared: false, interview: false, jobReady: false, readiness: false, dailyPractice: true, interviewProgress: false, learningPlan: false };
  it("is equal with the switch off and on", async () => {
    m(store.getStreakDoc).mockResolvedValue({ current: 2, best: 4, lastDay: today() });
    const mongo = await getHomeDashboard(req);
    on();
    fetchMock.mockResolvedValue(resp(200, { day: assignedJson(), streak: { current: 2, best: 4, lastDay: today() } }));
    const java = await getHomeDashboard(req);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(java.dailyPractice).toEqual(mongo.dailyPractice);
    expect(java.dailyPractice).toMatchObject({ status: "ready", data: { question: "Explain Redis", current: 2, best: 4 } });
  });
});
