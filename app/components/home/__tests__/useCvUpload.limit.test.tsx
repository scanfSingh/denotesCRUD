import { act, renderHook } from "@testing-library/react";
import { useCvUpload } from "../useCvUpload";

const LIMIT = "You've reached today's limit for CV analysis. It resets at 00:00 UTC.";

it("surfaces the 429 limit message from the upload route", async () => {
  global.fetch = jest.fn().mockResolvedValue({
    ok: false,
    status: 429,
    json: async () => ({ error: LIMIT, code: "AI_LIMIT_REACHED", feature: "cv" }),
  }) as unknown as typeof fetch;
  const { result } = renderHook(() => useCvUpload(null));
  const file = new File(["%PDF-1"], "cv.pdf", { type: "application/pdf" });
  await act(async () => {
    await result.current.upload(file);
  });
  expect(result.current.error).toBe(LIMIT);
});
