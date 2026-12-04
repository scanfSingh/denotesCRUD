/**
 * The only place AI prices live. USD per 1M tokens (or per minute of audio).
 * Prices checked 2026-12-03, verify against provider pages. Every value can be
 * overridden by env (see FEATURE_FLAGS.md); an invalid override is ignored.
 */

export interface TokenPrice {
  inputPerM: number;
  outputPerM: number;
}

function envNumber(name: string): number | undefined {
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return undefined;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

function withOverride(prefix: string, base: TokenPrice): TokenPrice {
  return {
    inputPerM: envNumber(`${prefix}_INPUT_PER_M`) ?? base.inputPerM,
    outputPerM: envNumber(`${prefix}_OUTPUT_PER_M`) ?? base.outputPerM,
  };
}

/** Gemini Flash introductory pricing ends after this instant (UTC). */
const GEMINI_PRICE_CHANGE = Date.UTC(2027, 0, 1);

function geminiFlashPrice(now: Date): TokenPrice {
  const inputSet = envNumber("AI_PRICE_GEMINI_FLASH_INPUT_PER_M");
  const outputSet = envNumber("AI_PRICE_GEMINI_FLASH_OUTPUT_PER_M");
  const base: TokenPrice =
    now.getTime() < GEMINI_PRICE_CHANGE
      ? { inputPerM: 0.75, outputPerM: 3.75 }
      : { inputPerM: 1.5, outputPerM: 7.5 };
  return { inputPerM: inputSet ?? base.inputPerM, outputPerM: outputSet ?? base.outputPerM };
}

const GROQ_GPT_OSS_120B: TokenPrice = { inputPerM: 0.15, outputPerM: 0.6 };
const GROQ_LLAMA_8B: TokenPrice = { inputPerM: 0.05, outputPerM: 0.08 };
const GROQ_LLAMA_70B: TokenPrice = { inputPerM: 0.59, outputPerM: 0.79 };

function groqPrice(model: string): TokenPrice {
  const id = model.toLowerCase();
  if (id === "openai/gpt-oss-120b") return withOverride("AI_PRICE_GROQ_GPT_OSS_120B", GROQ_GPT_OSS_120B);
  if (id.includes("70b")) return withOverride("AI_PRICE_GROQ_LLAMA_70B", GROQ_LLAMA_70B);
  if (id.includes("8b")) return withOverride("AI_PRICE_GROQ_LLAMA_8B", GROQ_LLAMA_8B);
  // Unknown model: use the highest known rate so the meter never under-counts.
  const all = [
    withOverride("AI_PRICE_GROQ_GPT_OSS_120B", GROQ_GPT_OSS_120B),
    withOverride("AI_PRICE_GROQ_LLAMA_8B", GROQ_LLAMA_8B),
    withOverride("AI_PRICE_GROQ_LLAMA_70B", GROQ_LLAMA_70B),
  ];
  return {
    inputPerM: Math.max(...all.map((p) => p.inputPerM)),
    outputPerM: Math.max(...all.map((p) => p.outputPerM)),
  };
}

function openaiChatPrice(model: string): TokenPrice {
  if (model === "gpt-4o-mini") {
    return withOverride("AI_PRICE_OPENAI_GPT_4O_MINI", { inputPerM: 0.15, outputPerM: 0.6 });
  }
  // Unknown chat model: gpt-4o rates.
  return { inputPerM: 2.5, outputPerM: 10 };
}

/** Price per 1M tokens for a provider/model at `now` (UTC date-aware). */
export function getTokenPrice(
  provider: "openai" | "gemini" | "groq",
  model: string,
  now: Date = new Date()
): TokenPrice {
  if (provider === "gemini") return geminiFlashPrice(now);
  if (provider === "groq") return groqPrice(model);
  return openaiChatPrice(model);
}

/** USD per minute of transcribed audio. */
export function getTranscribePricePerMin(model: string): number {
  if (model === "whisper-1") return envNumber("AI_PRICE_OPENAI_WHISPER_PER_MIN") ?? 0.006;
  return envNumber("AI_PRICE_OPENAI_TRANSCRIBE_MINI_PER_MIN") ?? 0.003;
}

/** USD to integer micro-USD, rounded up, minimum 1. */
export function usdToMicro(usd: number): number {
  if (!Number.isFinite(usd) || usd <= 0) return 1;
  return Math.max(1, Math.ceil(usd * 1_000_000 - 1e-9));
}

export function tokenCostMicroUsd(
  price: TokenPrice,
  inputTokens: number,
  outputTokens: number
): number {
  // price per 1M tokens in USD == micro-USD per token.
  return usdToMicro((inputTokens * price.inputPerM + outputTokens * price.outputPerM) / 1_000_000);
}

export function transcriptionCostMicroUsd(model: string, seconds: number): number {
  return usdToMicro((Math.max(0, seconds) / 60) * getTranscribePricePerMin(model));
}
