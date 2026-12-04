/** @jest-environment node */
import {
  getTokenPrice,
  getTranscribePricePerMin,
  tokenCostMicroUsd,
  transcriptionCostMicroUsd,
  usdToMicro,
} from "../pricing";

const ENV_KEYS = [
  "AI_PRICE_GEMINI_FLASH_INPUT_PER_M",
  "AI_PRICE_GEMINI_FLASH_OUTPUT_PER_M",
  "AI_PRICE_GROQ_LLAMA_8B_INPUT_PER_M",
  "AI_PRICE_OPENAI_WHISPER_PER_MIN",
  "AI_PRICE_OPENAI_TRANSCRIBE_MINI_PER_MIN",
];
afterEach(() => ENV_KEYS.forEach((k) => delete process.env[k]));

describe("Gemini Flash date-aware price", () => {
  it("is 0.75/3.75 until the end of 2026 (UTC)", () => {
    expect(getTokenPrice("gemini", "gemini-3.6-flash", new Date("2026-12-31T23:59:59Z"))).toEqual({
      inputPerM: 0.75,
      outputPerM: 3.75,
    });
  });

  it("is 1.50/7.50 from 2027-01-01 (UTC)", () => {
    expect(getTokenPrice("gemini", "gemini-3.6-flash", new Date("2027-01-01T00:00:00Z"))).toEqual({
      inputPerM: 1.5,
      outputPerM: 7.5,
    });
  });

  it("an env override replaces the schedule; an invalid one is ignored", () => {
    process.env.AI_PRICE_GEMINI_FLASH_INPUT_PER_M = "2";
    process.env.AI_PRICE_GEMINI_FLASH_OUTPUT_PER_M = "abc";
    expect(getTokenPrice("gemini", "x-flash", new Date("2026-06-01Z"))).toEqual({ inputPerM: 2, outputPerM: 3.75 });
    expect(getTokenPrice("gemini", "x-flash", new Date("2027-06-01Z"))).toEqual({ inputPerM: 2, outputPerM: 7.5 });
  });
});

describe("Groq model selection", () => {
  it("matches gpt-oss-120b, 8B and 70B", () => {
    expect(getTokenPrice("groq", "openai/gpt-oss-120b")).toEqual({ inputPerM: 0.15, outputPerM: 0.6 });
    expect(getTokenPrice("groq", "llama-3.1-8b-instant")).toEqual({ inputPerM: 0.05, outputPerM: 0.08 });
    expect(getTokenPrice("groq", "llama-3.3-70b-versatile")).toEqual({ inputPerM: 0.59, outputPerM: 0.79 });
  });

  it("uses the highest known rate for an unknown model", () => {
    expect(getTokenPrice("groq", "mystery-model")).toEqual({ inputPerM: 0.59, outputPerM: 0.79 });
  });

  it("applies env overrides per model", () => {
    process.env.AI_PRICE_GROQ_LLAMA_8B_INPUT_PER_M = "0.5";
    expect(getTokenPrice("groq", "llama-3.1-8b-instant").inputPerM).toBe(0.5);
  });
});

describe("OpenAI prices", () => {
  it("prices gpt-4o-mini and falls back to gpt-4o rates for unknown chat models", () => {
    expect(getTokenPrice("openai", "gpt-4o-mini")).toEqual({ inputPerM: 0.15, outputPerM: 0.6 });
    expect(getTokenPrice("openai", "other")).toEqual({ inputPerM: 2.5, outputPerM: 10 });
  });

  it("has per-minute transcription rates and env overrides", () => {
    expect(getTranscribePricePerMin("gpt-4o-mini-transcribe")).toBe(0.003);
    expect(getTranscribePricePerMin("whisper-1")).toBe(0.006);
    process.env.AI_PRICE_OPENAI_WHISPER_PER_MIN = "0.01";
    expect(getTranscribePricePerMin("whisper-1")).toBe(0.01);
  });
});

describe("rounding", () => {
  it("rounds up with a minimum of 1 micro-USD", () => {
    expect(usdToMicro(0)).toBe(1);
    expect(usdToMicro(0.0000001)).toBe(1);
    expect(usdToMicro(0.0000011)).toBe(2);
    expect(usdToMicro(0.00015)).toBe(150);
  });

  it("computes token and transcription cost", () => {
    // 1000 in + 1000 out at 0.15/0.60 per M = 0.00075 USD
    expect(tokenCostMicroUsd({ inputPerM: 0.15, outputPerM: 0.6 }, 1000, 1000)).toBe(750);
    // 60 s at 0.006/min = 0.006 USD
    expect(transcriptionCostMicroUsd("whisper-1", 60)).toBe(6000);
  });
});
