/** @jest-environment node */
const mockFetch = jest.fn();
jest.mock("../client", () => {
  const actual = jest.requireActual("../client");
  return { ...actual, javaFetch: (...a: unknown[]) => mockFetch(...a) };
});
import { JavaApiHttpError, JavaApiNotSent, JavaApiUnavailable } from "../client";
import { javaCompleteDay, javaGetDay, javaOpenDay, toResult } from "../dailyPracticeClient";

const U = "507f1f77bcf86cd799439011";
const D = "2026-12-15";
beforeEach(() => mockFetch.mockReset());

const assigned = { day: D, topic: "Git", question: "Q?", status: "assigned" };
const completed = { ...assigned, status: "completed", score: 7, feedback: "ok" };

describe("toResult", () => {
  it("maps an assigned day without score/feedback and a null streak", () => {
    expect(toResult({ day: { ...assigned, score: 3, feedback: "leak" }, streak: null })).toEqual({ doc: assigned, streak: null });
  });
  it("maps a completed day, the streak and won", () => {
    expect(toResult({ day: completed, streak: { current: 2, best: 3, lastDay: D }, won: false })).toEqual({
      doc: completed,
      streak: { current: 2, best: 3, lastDay: D },
      won: false,
    });
  });
  it("never exposes an answer", () => {
    const r = toResult({ day: { ...completed, answer: "secret" } as never, streak: null });
    expect(JSON.stringify(r)).not.toContain("secret");
  });
  it.each([null, {}, { day: { day: D } }, { day: { ...assigned, status: "weird" } }, { day: assigned, streak: { current: "1" } }])(
    "treats a malformed response as unavailable (%j)",
    (bad) => {
      expect(() => toResult(bad as never)).toThrow(JavaApiUnavailable);
    }
  );
});

describe("dailyPracticeClient", () => {
  it("open POSTs with the dailyPractice slice and no body", async () => {
    mockFetch.mockResolvedValue({ day: assigned, streak: null });
    expect(await javaOpenDay(U, D)).toEqual({ doc: assigned, streak: null });
    expect(mockFetch).toHaveBeenCalledWith({ method: "POST", path: `/api/v1/daily-practice/days/${D}/open`, userId: U, slice: "dailyPractice" });
  });
  it("get GETs and maps the exact 'Day not found' 404 to null", async () => {
    mockFetch.mockResolvedValueOnce({ day: assigned, streak: null });
    expect((await javaGetDay(U, D))?.doc.topic).toBe("Git");
    expect(mockFetch).toHaveBeenLastCalledWith({ method: "GET", path: `/api/v1/daily-practice/days/${D}`, userId: U, slice: "dailyPractice" });
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(404, "Day not found"));
    expect(await javaGetDay(U, D)).toBeNull();
  });
  it("a route-missing 404 or any other 4xx is unavailable, not 'no day'", async () => {
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(404, "Not found"));
    await expect(javaGetDay(U, D)).rejects.toBeInstanceOf(JavaApiUnavailable);
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(400, "Invalid day"));
    await expect(javaOpenDay(U, D)).rejects.toBeInstanceOf(JavaApiUnavailable);
  });
  it("passes through NotSent and Unavailable untouched", async () => {
    mockFetch.mockRejectedValueOnce(new JavaApiNotSent("x"));
    await expect(javaGetDay(U, D)).rejects.toBeInstanceOf(JavaApiNotSent);
    mockFetch.mockRejectedValueOnce(new JavaApiUnavailable("x"));
    await expect(javaOpenDay(U, D)).rejects.toBeInstanceOf(JavaApiUnavailable);
  });
  it("complete POSTs exactly {answer, score, feedback}; 'Day not found' is null", async () => {
    mockFetch.mockResolvedValueOnce({ day: completed, streak: { current: 1, best: 1, lastDay: D }, won: true });
    const body = { answer: "a".repeat(30), score: 7, feedback: "ok" };
    expect((await javaCompleteDay(U, D, body))?.won).toBe(true);
    expect(mockFetch).toHaveBeenLastCalledWith({ method: "POST", path: `/api/v1/daily-practice/days/${D}/complete`, userId: U, body, slice: "dailyPractice" });
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(404, "Day not found"));
    expect(await javaCompleteDay(U, D, body)).toBeNull();
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(404, "Not found"));
    await expect(javaCompleteDay(U, D, body)).rejects.toBeInstanceOf(JavaApiUnavailable);
  });
});
