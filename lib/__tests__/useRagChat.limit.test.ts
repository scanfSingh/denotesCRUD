import { act, renderHook } from "@testing-library/react";

jest.mock("../../app/rag-actions", () => ({ syncMyContent: jest.fn() }));

import { useRagChat } from "../useRagChat";

const LIMIT = "You've reached today's limit for chat. It resets at 00:00 UTC.";

it("shows the friendly 429 limit message as the chat error", async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status: 429,
    json: async () => ({ error: LIMIT, code: "AI_LIMIT_REACHED", feature: "rag" }),
  }) as unknown as typeof fetch;
  const { result } = renderHook(() => useRagChat());
  await act(async () => {
    await result.current.sendMessage("hello");
  });
  expect(result.current.error).toBe(LIMIT);
});
