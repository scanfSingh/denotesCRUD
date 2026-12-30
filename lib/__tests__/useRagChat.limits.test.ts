import { act, renderHook } from "@testing-library/react";

jest.mock("../../app/rag-actions", () => ({ syncMyNotesToRag: jest.fn() }));

import { useRagChat } from "../useRagChat";

const KEY = "denotes-rag-session-id";
const LIMIT = 2_000;
const tooLong = (n: string) =>
  `Your message is too long: ${n} characters. The limit is 2,000. Shorten it and send it again. Your text is still in the box.`;
const fetchMock = jest.fn();
const sent = () => fetchMock.mock.calls.map(([, init]) => JSON.parse(init.body));

beforeEach(() => {
  window.localStorage.clear();
  fetchMock.mockReset().mockResolvedValue({ ok: true, json: async () => ({ answer: "Hi", sources: [] }) });
  global.fetch = fetchMock as unknown as typeof fetch;
});

function chat() {
  const { result } = renderHook(() => useRagChat());
  return {
    now: () => result.current,
    type: (text: string) => act(() => result.current.setInput(text)),
    send: () => act(() => result.current.sendMessage()),
  };
}

it("does not send a message over the limit, says why and keeps the text", async () => {
  const { now, type, send } = chat();
  const text = "a".repeat(LIMIT + 1);
  type(text);
  expect(now().error).toBeNull();
  await send();
  expect(fetchMock).not.toHaveBeenCalled();
  expect(now().messages).toEqual([]);
  expect(now().input).toBe(text);
  expect(now().error).toBe(tooLong("2,001"));

  type("b".repeat(LIMIT + 5));
  expect(now().error).toBe(tooLong("2,001"));
  type("b".repeat(LIMIT));
  expect(now().error).toBeNull();
  await send();
  expect(sent()[0].message).toBe("b".repeat(LIMIT));
});

it("does not count spaces around the message", async () => {
  const { now, type, send } = chat();
  type(`  ${"a".repeat(LIMIT)}  `);
  await send();
  expect(sent()[0].message).toBe("a".repeat(LIMIT));
  expect(now().error).toBeNull();
});

it("a new conversation clears the length message", async () => {
  const { now, type, send } = chat();
  type("a".repeat(LIMIT + 1));
  await send();
  expect(now().error).not.toBeNull();
  await act(() => now().resetChat());
  expect(now().error).toBeNull();
});

it("keeps another error while the text is edited", async () => {
  fetchMock.mockResolvedValue({ ok: false, json: async () => ({ error: "Switched off" }) });
  const { now, type, send } = chat();
  type("Question");
  await send();
  type("Question two");
  expect(now().error).toBe("Switched off");
});

it.each(["older-id", "s".repeat(100)])("keeps using a stored session id", async (id) => {
  window.localStorage.setItem(KEY, id);
  const { type, send } = chat();
  type("Hello");
  await send();
  expect(sent()[0].sessionId).toBe(id);
  expect(window.localStorage.getItem(KEY)).toBe(id);
});

it("replaces a stored session id that is too long, and saves the new one", async () => {
  const old = "s".repeat(101);
  window.localStorage.setItem(KEY, old);
  const { type, send } = chat();
  type("Hello");
  await send();
  const id = sent()[0].sessionId;
  expect(id).not.toBe(old);
  expect(id.length).toBeGreaterThan(0);
  expect(id.length).toBeLessThanOrEqual(100);
  expect(window.localStorage.getItem(KEY)).toBe(id);
});
