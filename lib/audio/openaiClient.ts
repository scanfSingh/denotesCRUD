import OpenAI from "openai";

/** Shared OpenAI client factory. Returns null when OPENAI_API_KEY is not set. */
export function getOpenAIClient(): OpenAI | null {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return null;
  }
  return new OpenAI({ apiKey });
}
