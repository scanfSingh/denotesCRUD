import { toFile } from "openai";
import type OpenAI from "openai";
import { requestTime, withTimeout, type AiCallOptions } from "@/lib/ai/deadline";

export const PRIMARY_TRANSCRIBE_MODEL = "gpt-4o-mini-transcribe";
export const FALLBACK_TRANSCRIBE_MODEL = "whisper-1";

/** True for a 404 or `model_not_found` error (e.g. account without access to the model). */
export function isModelNotFound(err: unknown): boolean {
  if (!err || typeof err !== "object") return false;
  const e = err as { status?: unknown; code?: unknown };
  return e.status === 404 || e.code === "model_not_found";
}

/**
 * Transcribe audio with OpenAI. Retries once with whisper-1 only when the
 * primary model is unavailable; other errors are rethrown unchanged. Returns
 * the model that succeeded so the caller can price it. Both models and the
 * client's own retries share `options.deadlineAt`.
 */
export async function transcribeAudio(
  client: OpenAI,
  buffer: Buffer,
  name: string,
  type: string,
  options: AiCallOptions = {}
): Promise<{ text: string; model: string }> {
  const run = async (model: string) => {
    const file = await toFile(buffer, name, { type });
    const result = await withTimeout(requestTime(options.deadlineAt, false), (signal) =>
      client.audio.transcriptions.create({ file, model }, signal ? { signal } : undefined)
    );
    return { text: (result.text ?? "").trim(), model };
  };
  try {
    return await run(PRIMARY_TRANSCRIBE_MODEL);
  } catch (err) {
    if (!isModelNotFound(err)) throw err;
    return await run(FALLBACK_TRANSCRIBE_MODEL);
  }
}
