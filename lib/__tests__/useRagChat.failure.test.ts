import { act, renderHook } from "@testing-library/react";

jest.mock("../../app/rag-actions", () => ({ syncMyNotesToRag: jest.fn() }));

import { useRagChat } from "../useRagChat";

const FAILED = "The assistant couldn't answer just now. Please try again in a few minutes.";
const fetchMock = jest.fn();
const json = (status: number, body: unknown) => ({ ok: status < 300, status, json: async () => body });
const notJson = (status: number) => ({
  ok: status < 300,
  status,
  json: async () => {
    throw new SyntaxError("Unexpected token '<'");
  },
});

beforeEach(() => {
  fetchMock.mockReset();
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

it("puts a failed question back and shows it once after sending it again", async () => {
  const { now, type, send } = chat();
  fetchMock.mockResolvedValueOnce(json(503, { error: FAILED }));
  type("What is Docker?");
  await send();
  expect(now().error).toBe(FAILED);
  expect(now().input).toBe("What is Docker?");
  expect(now().messages).toEqual([]);

  fetchMock.mockResolvedValueOnce(json(200, { answer: "A container tool", sources: [] }));
  await send();
  expect(now().error).toBeNull();
  expect(now().input).toBe("");
  expect(now().messages.map((m) => m.content)).toEqual(["What is Docker?", "A container tool"]);
});

it("removes only the failed bubble when the same question was answered before", async () => {
  const { now, type, send } = chat();
  fetchMock.mockResolvedValueOnce(json(200, { answer: "First answer" }));
  type("Same");
  await send();
  fetchMock.mockResolvedValueOnce(json(503, { error: FAILED }));
  type("Same");
  await send();
  expect(now().messages.map((m) => m.content)).toEqual(["Same", "First answer"]);
});

it("keeps new text and the failed bubble", async () => {
  const { now, type } = chat();
  let fail!: (value: unknown) => void;
  fetchMock.mockReturnValueOnce(new Promise((resolve) => (fail = resolve)));
  type("First");
  let sent!: Promise<void>;
  act(() => void (sent = now().sendMessage()));
  type("Second");
  await act(async () => {
    fail(json(503, { error: FAILED }));
    await sent;
  });
  expect(now().input).toBe("Second");
  expect(now().messages.map((m) => m.content)).toEqual(["First"]);
});

it.each([
  ["a lost connection", () => fetchMock.mockRejectedValueOnce(new TypeError("Failed to fetch"))],
  ["a failure that is not JSON", () => fetchMock.mockResolvedValueOnce(notJson(504))],
  ["a success that is not JSON", () => fetchMock.mockResolvedValueOnce(notJson(200))],
  ["a failure whose error is not a text", () => fetchMock.mockResolvedValueOnce(json(500, { error: { code: "500" } }))],
])("shows the general text for %s", async (_name, reply) => {
  const { now, type, send } = chat();
  reply();
  type("Question");
  await send();
  expect(now().error).toBe(FAILED);
  expect(now().input).toBe("Question");
  expect(now().loading).toBe(false);
});

it.each([
  ["failed", json(503, { error: FAILED })],
  ["answered", json(200, { answer: "Late", sources: [] })],
])("a new conversation ignores an earlier question that is %s later", async (_name, reply) => {
  const { now, type } = chat();
  let settle!: (value: unknown) => void;
  fetchMock.mockReturnValueOnce(new Promise((resolve) => (settle = resolve)));
  type("Old question");
  let sent!: Promise<void>;
  act(() => {
    sent = now().sendMessage();
  });
  fetchMock.mockResolvedValueOnce(json(200, {}));
  await act(() => now().resetChat());
  await act(async () => {
    settle(reply);
    await sent;
  });
  expect(now().messages).toEqual([]);
  expect(now().input).toBe("");
  expect(now().error).toBeNull();
  expect(now().loading).toBe(false);
});
