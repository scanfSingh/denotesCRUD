/** @jest-environment node */
import { AI_DEADLINE_MS, AI_PRIMARY_MS } from "@/lib/interview/finishConfig";
import {
  CHAT_PRIMARY_MS,
  MIN_TOPIC_START_MS,
  REQUEST_END_MS,
  aiDeadline,
  requestTime,
  withTimeout,
} from "../deadline";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

it("has the agreed limits", () => {
  expect([AI_DEADLINE_MS, AI_PRIMARY_MS, REQUEST_END_MS, CHAT_PRIMARY_MS, MIN_TOPIC_START_MS]).toEqual([
    45_000, 30_000, 52_000, 25_000, 15_000,
  ]);
});

describe("aiDeadline", () => {
  it.each([
    ["45 seconds from now for an early start", 0, 45_000],
    ["45 seconds from now at the turning point", 7_000, 45_000],
    ["52 seconds after the request started for a late start", 20_000, 32_000],
  ])("is %s", (_name, elapsed, left) => {
    expect(aiDeadline(Date.now() - elapsed) - Date.now()).toBe(left);
  });
});

describe("requestTime", () => {
  it("has no limit without a deadline", () => {
    expect(requestTime(undefined, true)).toBeUndefined();
  });

  it("caps the main service only while a backup can follow", () => {
    const deadlineAt = Date.now() + 45_000;
    expect(requestTime(deadlineAt, true)).toBe(30_000);
    expect(requestTime(deadlineAt, true, CHAT_PRIMARY_MS)).toBe(25_000);
    expect(requestTime(deadlineAt, false, CHAT_PRIMARY_MS)).toBe(45_000);
    expect(requestTime(Date.now() + 9_000, true)).toBe(9_000);
  });

  it("throws when no time is left", () => {
    expect(() => requestTime(Date.now(), false)).toThrow("No time left");
  });
});

describe("withTimeout", () => {
  it("passes no signal without a limit", async () => {
    const run = jest.fn().mockResolvedValue("x");
    await expect(withTimeout(undefined, run)).resolves.toBe("x");
    expect(run).toHaveBeenCalledWith();
  });

  it("returns the reply and leaves no timer behind", async () => {
    await expect(withTimeout(100, async () => "x")).resolves.toBe("x");
    expect(jest.getTimerCount()).toBe(0);
  });

  it("rejects and aborts at the limit even if the work ignores the signal", async () => {
    let signal: AbortSignal | undefined;
    const settled = jest.fn();
    withTimeout(100, (s) => { signal = s; return new Promise(() => {}); }).catch(settled);
    await jest.advanceTimersByTimeAsync(99);
    expect(settled).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(settled).toHaveBeenCalledWith(expect.objectContaining({ message: "AI request timed out" }));
    expect(signal?.aborted).toBe(true);
  });
});
