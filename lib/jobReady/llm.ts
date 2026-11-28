/**
 * One JSON-returning LLM call for the CV flow. Gemini first, Groq as the
 * fallback, both from the centralized config (no new env vars). Same shape
 * as lib/interview/revisionTipGenerator.ts. Prompts and responses are never
 * logged; only provider and operation names.
 */
import OpenAI from "openai";
import { interviewConfig } from "@/lib/interview/config";
import { logError, logWarn } from "@/lib/logger";

const SCOPE = "lib/jobReady/llm";

export class AiUnavailableError extends Error {
  constructor(message = "AI provider unavailable") {
    super(message);
    this.name = "AiUnavailableError";
  }
}

class GeminiQuotaError extends Error {}

async function generateWithGemini(system: string, user: string): Promise<string> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${interviewConfig.gemini.model}:generateContent?key=${interviewConfig.gemini.apiKey}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: user }] }],
      systemInstruction: { parts: [{ text: system }] },
      generationConfig: {
        temperature: interviewConfig.gemini.temperature,
        responseMimeType: "application/json",
      },
    }),
  });
  const bodyText = await res.text();
  if (!res.ok) {
    // Status only: never put a response body in an error message.
    if (res.status === 429 || bodyText.includes("RESOURCE_EXHAUSTED")) {
      throw new GeminiQuotaError(`Gemini quota or rate limit (${res.status})`);
    }
    throw new Error(`Gemini request failed (${res.status})`);
  }
  const data = JSON.parse(bodyText);
  const text =
    data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") ?? "";
  return text.trim();
}

let _groq: OpenAI | null = null;
function getGroq(): OpenAI {
  if (!_groq) {
    _groq = new OpenAI({ apiKey: interviewConfig.groq.apiKey, baseURL: interviewConfig.groq.baseUrl });
  }
  return _groq;
}

async function generateWithGroq(system: string, user: string): Promise<string> {
  const completion = await getGroq().chat.completions.create({
    model: interviewConfig.groq.model,
    messages: [
      { role: "system", content: system },
      { role: "user", content: user },
    ],
    temperature: interviewConfig.groq.temperature,
    response_format: { type: "json_object" },
  });
  return completion.choices[0]?.message?.content?.trim() || "";
}

/** Returns the model's raw JSON text. Throws AiUnavailableError if no provider answers. */
export async function generateJsonText(system: string, user: string): Promise<string> {
  if (interviewConfig.gemini.apiKey) {
    try {
      const text = await generateWithGemini(system, user);
      if (text) return text;
    } catch (err) {
      const ctx = { provider: "gemini", operation: "generate", fallback: "groq" };
      if (err instanceof GeminiQuotaError) logWarn(SCOPE, err, ctx);
      else logError(SCOPE, err, ctx);
    }
  }

  if (interviewConfig.groq.apiKey) {
    try {
      const text = await generateWithGroq(system, user);
      if (text) return text;
      throw new Error("Empty response from Groq");
    } catch (err) {
      logError(SCOPE, err, { provider: "groq", operation: "generate" });
    }
  }

  throw new AiUnavailableError();
}
