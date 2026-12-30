/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn() }));
jest.mock("@/lib/ai/budget", () => ({ AiBudgetError: class AiBudgetError extends Error {} }));
jest.mock("../llm", () => ({ generateJsonText: jest.fn() }));
jest.mock("../stateStore", () => ({
  getState: jest.fn(),
  savePlan: jest.fn(),
  updateGeneration: jest.fn(),
  getDismissedCvKeys: jest.fn(),
}));
jest.mock("../cvTopicStore", () => ({ ensureCvSubject: jest.fn(), listCvTopics: jest.fn(), insertCvTopic: jest.fn() }));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: jest.fn() }));

import { ensureCvSubject, insertCvTopic, listCvTopics } from "../cvTopicStore";
import { planCv, runBatch } from "../generation";
import { generateJsonText } from "../llm";
import { getDismissedCvKeys, getState, savePlan, updateGeneration } from "../stateStore";

const m = (fn: unknown) => fn as jest.Mock;
const ai = m(generateJsonText);
const NOTES = JSON.stringify({ summary: "S", bullets: ["a", "b"] });
const START = new Date("2026-05-01T10:00:00Z").getTime();
const deadlineAt = START + 45_000;

/** An AI call that takes `ms`, then answers or fails. */
const taking = (ms: number, ok = true) => async () => {
  jest.setSystemTime(Date.now() + ms);
  if (!ok) throw new Error("timed out");
  return NOTES;
};
const statuses = () => m(updateGeneration).mock.calls[0][1].items.map((i: { status: string }) => i.status);

beforeEach(() => {
  jest.useFakeTimers({ now: START });
  jest.resetAllMocks();
  m(getDismissedCvKeys).mockResolvedValue([]);
  m(listCvTopics).mockResolvedValue([]);
  m(ensureCvSubject).mockResolvedValue("subject");
  m(insertCvTopic).mockResolvedValue({ status: "inserted", topicId: "t" });
  m(getState).mockResolvedValue({
    generation: {
      status: "running",
      items: ["a", "b", "c"].map((cvKey) => ({ cvKey, title: cvKey, kind: "skill", status: "pending" })),
    },
  });
  ai.mockImplementation(taking(0));
});
afterEach(() => jest.useRealTimers());

describe("runBatch time limit", () => {
  it("always starts the first topic, and leaves the others for the next step", async () => {
    await expect(runBatch("u", { deadlineAt: START + 5_000 })).resolves.toBe("running");
    expect(ai).toHaveBeenCalledTimes(1);
    expect(statuses()).toEqual(["done", "pending", "pending"]);
  });

  it.each([
    ["starts the next topic with 15 seconds left", 30_000, 3],
    ["keeps the next topic pending with 14 seconds left", 31_000, 1],
  ])("%s", async (_name, firstTakes, calls) => {
    ai.mockImplementationOnce(taking(firstTakes));
    await runBatch("u", { deadlineAt });
    expect(ai).toHaveBeenCalledTimes(calls);
    expect(statuses()[0]).toBe("done");
    expect(statuses()[1]).toBe(calls === 1 ? "pending" : "done");
  });

  it("leaves a third of the time for the backup", async () => {
    ai.mockImplementationOnce(taking(15_000)).mockImplementationOnce(taking(12_000));
    await runBatch("u", { deadlineAt });
    expect(ai.mock.calls.map((c) => c[2])).toEqual([
      { deadlineAt, primaryMs: 30_000 },
      { deadlineAt, primaryMs: 20_000 },
      { deadlineAt, primaryMs: 12_000 },
    ]);
  });

  it("marks a topic whose own call times out as failed and keeps the finished one", async () => {
    ai.mockImplementationOnce(taking(20_000)).mockImplementationOnce(taking(25_000, false));
    await expect(runBatch("u", { deadlineAt })).resolves.toBe("running");
    expect(statuses()).toEqual(["done", "failed", "pending"]);
    expect(insertCvTopic).toHaveBeenCalledTimes(1);
  });

  it("runs the whole batch without a time limit", async () => {
    await expect(runBatch("u")).resolves.toBe("done");
    expect(ai.mock.calls.map((c) => c[2])).toEqual([{}, {}, {}]);
  });
});

it("planCv passes its time limit on, and a timeout leaves the plan ready to retry", async () => {
  ai.mockRejectedValue(new Error("timed out"));
  await expect(planCv("u", "cv", "hash", { deadlineAt })).resolves.toBe("plan_failed");
  expect(ai.mock.calls[0][2]).toEqual({ deadlineAt });
  expect(savePlan).toHaveBeenCalledWith("u", { status: "plan_failed", resumeHash: "hash", items: [] });
});
