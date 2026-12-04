/** @jest-environment node */
import type OpenAI from "openai";
import { transcribeAudio, isModelNotFound, PRIMARY_TRANSCRIBE_MODEL, FALLBACK_TRANSCRIBE_MODEL } from "../transcribe";

const create = jest.fn();
const client = { audio: { transcriptions: { create } } } as unknown as OpenAI;
const run = () => transcribeAudio(client, Buffer.from("abc"), "audio.webm", "audio/webm");

beforeEach(() => jest.clearAllMocks());

describe("isModelNotFound", () => {
  it("detects 404 and model_not_found only", () => {
    expect(isModelNotFound({ status: 404 })).toBe(true);
    expect(isModelNotFound({ code: "model_not_found" })).toBe(true);
    expect(isModelNotFound({ status: 429 })).toBe(false);
    expect(isModelNotFound(null)).toBe(false);
  });
});

describe("transcribeAudio", () => {
  it("uses the primary model", async () => {
    create.mockResolvedValue({ text: " hello " });
    expect(await run()).toEqual({ text: "hello", model: PRIMARY_TRANSCRIBE_MODEL });
    expect(create).toHaveBeenCalledTimes(1);
    expect(create.mock.calls[0][0].model).toBe(PRIMARY_TRANSCRIBE_MODEL);
  });

  it("retries once with whisper-1 on 404", async () => {
    create.mockRejectedValueOnce({ status: 404 }).mockResolvedValueOnce({ text: "ok" });
    expect(await run()).toEqual({ text: "ok", model: FALLBACK_TRANSCRIBE_MODEL });
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[1][0].model).toBe(FALLBACK_TRANSCRIBE_MODEL);
  });

  it.each([429, 500, 400])("does not retry on %s", async (status) => {
    create.mockRejectedValue({ status });
    await expect(run()).rejects.toEqual({ status });
    expect(create).toHaveBeenCalledTimes(1);
  });
});
