/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a) }));
jest.mock("../config", () => ({ ragConfig: { upstash: { url: "http://u", token: "TOKEN-SENTINEL" }, topK: 5 } }));
const mockUpsert = jest.fn();
const mockQuery = jest.fn();
const mockInfo = jest.fn();
const mockReset = jest.fn();
jest.mock("@upstash/vector", () => ({
  Index: jest.fn().mockImplementation(() => ({
    upsert: mockUpsert,
    query: mockQuery,
    info: mockInfo,
    reset: mockReset,
    namespace: () => ({ upsert: mockUpsert, query: mockQuery, reset: mockReset }),
  })),
}));

import { storeChunks, retrieve, vectorStoreStats, resetVectorStore } from "../vectorStore";

beforeEach(() => jest.clearAllMocks());

const ops: Array<[string, () => Promise<unknown>, jest.Mock]> = [
  ["upsert", () => storeChunks([{ sourceUrl: "u", title: "t", chunkIndex: 0, text: "SECRET-NOTE-123" }]), mockUpsert],
  ["query", () => retrieve("SECRET-NOTE-123"), mockQuery],
  ["info", () => vectorStoreStats(), mockInfo],
  ["reset", () => resetVectorStore(), mockReset],
];

it.each(ops)("%s: logs provider + operation and re-throws the original error", async (op, run, mock) => {
  const err = new Error("upstash down");
  mock.mockRejectedValue(err);
  await expect(run()).rejects.toBe(err);
  expect(mockLogError).toHaveBeenCalledTimes(1);
  expect(mockLogError.mock.calls[0][0]).toBe("provider/upstash-vector");
  expect(mockLogError.mock.calls[0][2]).toEqual({ provider: "upstash-vector", operation: op });
  expect(JSON.stringify(mockLogError.mock.calls[0][2])).not.toMatch(/SECRET-NOTE-123|TOKEN-SENTINEL/);
});

it("does not log on success", async () => {
  mockQuery.mockResolvedValue([{ data: "x", score: 1, metadata: {} }]);
  await expect(retrieve("q")).resolves.toHaveLength(1);
  expect(mockLogError).not.toHaveBeenCalled();
});
