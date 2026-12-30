/**
 * One JSON-returning LLM call for the CV flow. Gemini first, Groq as the
 * fallback, both from the centralized config (no new env vars). Same shape
 * as lib/interview/revisionTipGenerator.ts. Prompts and responses are never
 * logged; only provider and operation names.
 */
import OpenAI from "openai";
import { interviewConfig } from "@/lib/interview/config";
import { logError, logWarn } from "@/lib/logger";
import { requestTime, withTimeout, type AiCallOptions } from "@/lib/ai/deadline";
import { geminiHeaders, geminiUrl, redactSecret } from "@/lib/ai/gemini";
import { AiBudgetError, isProviderOverCap } from "@/lib/ai/budget";
import { recordTokenSpend } from "@/lib/ai/spend";

const SCOPE = "lib/jobReady/llm";

export class AiUnavailableError extends Error {
  constructor(message = "AI provider unavailable") {
    super(message);
    this.name = "AiUnavailableError";
  }
}

class GeminiQuotaError extends Error {}

async function generateWithGemini(system: string, user: string, options: AiCallOptions): Promise<string> {
  if (await isProviderOverCap("gemini")) throw new AiBudgetError();
  const url = geminiUrl(interviewConfig.gemini.model);
  const timeoutMs = requestTime(options.deadlineAt, Boolean(interviewConfig.groq.apiKey), options.primaryMs);
  const { res, bodyText } = await withTimeout(timeoutMs, async (signal) => {
    const res = await fetch(url, {
      method: "POST",
      headers: geminiHeaders(interviewConfig.gemini.apiKey),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: user }] }],
        systemInstruction: { parts: [{ text: system }] },
        generationConfig: {
          temperature: interviewConfig.gemini.temperature,
          responseMimeType: "application/json",
        },
      }),
      ...(signal ? { signal } : {}),
    });
    return { res, bodyText: await res.text() };
  });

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
  await recordTokenSpend({
    provider: "gemini",
    model: interviewConfig.gemini.model,
    usage: data?.usageMetadata,
    inputText: system + user,
    outputText: text,
  });
  return text.trim();
}

let _groq: OpenAI | null = null;
function getGroq(): OpenAI {
  if (!_groq) {
    _groq = new OpenAI({ apiKey: interviewConfig.groq.apiKey, baseURL: interviewConfig.groq.baseUrl });
  }
  return _groq;
}

async function generateWithGroq(system: string, user: string, options: AiCallOptions): Promise<string> {
  if (await isProviderOverCap("groq")) throw new AiBudgetError();
  const groq = getGroq();
  const completion = await withTimeout(requestTime(options.deadlineAt, false), (signal) =>
    groq.chat.completions.create(
      {
        model: interviewConfig.groq.model,
        messages: [
          { role: "system", content: system },
          { role: "user", content: user },
        ],
        temperature: interviewConfig.groq.temperature,
        response_format: { type: "json_object" },
      },
      signal ? { signal } : undefined
    )
  );
  const text = completion.choices[0]?.message?.content?.trim() || "";
  await recordTokenSpend({
    provider: "groq",
    model: interviewConfig.groq.model,
    usage: completion.usage,
    inputText: system + user,
    outputText: text,
  });
  return text;
}

/** Returns the model's raw JSON text. Throws AiUnavailableError if no provider answers. */
export async function generateJsonText(
  system: string,
  user: string,
  options: AiCallOptions = {}
): Promise<string> {
  let geminiBlocked = false;

  if (interviewConfig.gemini.apiKey) {
    try {
      const text = await generateWithGemini(system, user, options);
      if (text) return text;
    } catch (err) {
      if (err instanceof AiBudgetError) geminiBlocked = true;
      const ctx = { provider: "gemini", operation: "generate", fallback: "groq" };
      if (err instanceof GeminiQuotaError || err instanceof AiBudgetError) logWarn(SCOPE, err, ctx);
      else logError(SCOPE, err, ctx);
    }
  }

  if (interviewConfig.groq.apiKey) {
    try {
      const text = await generateWithGroq(system, user, options);
      if (text) return text;
      throw new Error("Empty response from Groq");
    } catch (err) {
      // Both providers over budget: surface the friendly error, not AiUnavailableError.
      if (err instanceof AiBudgetError && (geminiBlocked || !interviewConfig.gemini.apiKey)) throw err;
      logError(SCOPE, err, { provider: "groq", operation: "generate" });
    }
  }

  if (geminiBlocked) throw new AiBudgetError();
  throw new AiUnavailableError();
}
