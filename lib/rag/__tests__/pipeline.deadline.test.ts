/** @jest-environment node */
const mockRetrieve = jest.fn();
jest.mock("../vectorStore", () => ({ retrieveForUser: (...a: unknown[]) => mockRetrieve(...a) }));
const mockGenerate = jest.fn();
jest.mock("../generator", () => ({ generateAnswer: (...a: unknown[]) => mockGenerate(...a) }));
const mockAppend = jest.fn();
jest.mock("../history", () => ({ getHistory: async () => [], appendTurn: (...a: unknown[]) => mockAppend(...a) }));

import { chat } from "../pipeline";

const chunk = { text: "t", sourceUrl: "u", title: "T", score: 0.9 };

beforeEach(() => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  mockGenerate.mockResolvedValue("answer");
});
afterEach(() => jest.useRealTimers());

it("counts the search in the time limit and gives the main service 25 seconds", async () => {
  const startedAt = Date.now();
  mockRetrieve.mockImplementation(() => new Promise((done) => setTimeout(() => done([chunk]), 8_000)));
  const reply = chat("u1", "s", "q", { startedAt });
  await jest.advanceTimersByTimeAsync(8_000);
  await expect(reply).resolves.toMatchObject({ answer: "answer" });
  expect(mockGenerate).toHaveBeenCalledWith("q", [chunk], [], { deadlineAt: startedAt + 45_000, primaryMs: 25_000 });
});

it("ends a search that never answers at the time limit, without an answer or a history entry", async () => {
  mockRetrieve.mockImplementation(() => new Promise(() => {}));
  const failed = jest.fn();
  chat("u1", "s", "q", { startedAt: Date.now() - 20_000 }).catch(failed);
  await jest.advanceTimersByTimeAsync(31_999);
  expect(failed).not.toHaveBeenCalled();
  await jest.advanceTimersByTimeAsync(1);
  expect(failed).toHaveBeenCalledTimes(1);
  expect(mockGenerate).not.toHaveBeenCalled();
  expect(mockAppend).not.toHaveBeenCalled();
});
