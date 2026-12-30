/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a) }));
jest.mock("../config", () => ({
  ragConfig: { upstash: { url: "http://vector.test", token: "dummy" }, topK: 5, chunk: { size: 500, overlap: 50 } },
}));
jest.mock("../notesLoader", () => ({
  loadUserContent: async () => [{ url: "note", title: "Note", text: "some text to index" }],
}));
let mockAfter: Promise<void> | undefined;
jest.mock("next/server", () => ({ after: (task: () => Promise<void>) => { mockAfter = task(); } }));

import { scheduleUserContentReindex } from "../ingest";
import { resetVectorStore, retrieve, storeChunks, vectorStoreStats } from "../vectorStore";

const fetchMock = jest.fn();
const ok = (result: unknown) => new Response(JSON.stringify({ result }), { status: 200 });
/** Like a real request: it only ends when its signal aborts. */
const stall = (_url: string, init: RequestInit) =>
  new Promise((_done, reject) => init.signal?.addEventListener("abort", () => reject(init.signal?.reason)));

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
  // The built-in one runs on a clock that fake timers do not move.
  jest.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
    const controller = new AbortController();
    setTimeout(() => controller.abort(new DOMException("timed out", "TimeoutError")), ms);
    return controller.signal;
  });
});
afterEach(() => {
  jest.restoreAllMocks();
  jest.useRealTimers();
});

const chunk = { sourceUrl: "u", title: "t", chunkIndex: 0, text: "x" };
const INFO = { vectorCount: 1, pendingVectorCount: 0, namespaces: {} };

describe.each([
  ["query", 8_000, () => retrieve("q"), []],
  ["query in a user's namespace", 8_000, () => retrieve("q", 5, "user:1"), []],
  ["info", 8_000, () => vectorStoreStats(), INFO],
  ["upsert", 15_000, () => storeChunks([chunk]), "Success"],
  ["reset", 15_000, () => resetVectorStore("user:1"), "Success"],
])("%s", (_name, limit, call, result) => {
  it(`fails after ${limit / 1000} seconds, and the next call works`, async () => {
    fetchMock.mockImplementation(stall);
    const done = jest.fn();
    const failed = jest.fn();
    call().then(done, failed);
    await jest.advanceTimersByTimeAsync(limit - 1);
    expect(failed).not.toHaveBeenCalled();
    await jest.advanceTimersByTimeAsync(1);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(done).not.toHaveBeenCalled();
    expect(mockLogError).toHaveBeenCalledTimes(1);

    fetchMock.mockImplementation(async () => ok(result));
    await expect(call().then(() => "worked")).resolves.toBe("worked");
  });

  it("shares that time between its retries", async () => {
    fetchMock.mockRejectedValueOnce(new Error("network")).mockImplementation(stall);
    const failed = jest.fn();
    call().catch(failed);
    await jest.advanceTimersByTimeAsync(limit);
    expect(failed).toHaveBeenCalledTimes(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it("gives up after two retries", async () => {
  fetchMock.mockRejectedValue(new Error("network"));
  const failed = jest.fn();
  retrieve("q").catch(failed);
  await jest.advanceTimersByTimeAsync(200);
  expect(failed).toHaveBeenCalledTimes(1);
  expect(fetchMock).toHaveBeenCalledTimes(3);
});

it("a stalled background re-index neither blocks nor fails the save that scheduled it", async () => {
  fetchMock.mockImplementation(stall);
  expect(scheduleUserContentReindex("1")).toBeUndefined();
  await jest.advanceTimersByTimeAsync(15_000);
  await expect(mockAfter).resolves.toBeUndefined();
  expect(mockLogError).toHaveBeenCalledWith("lib/rag/ingest", expect.anything(), {
    userId: "1",
    operation: "background-reindex",
  });
});
