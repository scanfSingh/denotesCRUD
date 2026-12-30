/**
 * Generation: call Gemini with the retrieved context and produce a
 * grounded answer.
 *
 * Gemini is primary because it has a usable free tier. Once that free
 * tier is exhausted (or on any Gemini quota/rate-limit error), we
 * automatically fall back to Groq so the chat keeps working without
 * manual intervention. Groq exposes an OpenAI-compatible endpoint, so
 * the fallback path reuses the `openai` SDK pointed at Groq's base URL.
 */
import OpenAI from "openai";
import { ragConfig } from "./config";
import type { RetrievedChunk } from "./vectorStore";
import { logError, logWarn } from "@/lib/logger";
import { requestTime, withTimeout, type AiCallOptions } from "@/lib/ai/deadline";
import { geminiHeaders, geminiUrl, redactSecret } from "@/lib/ai/gemini";
import { AiBudgetError, isProviderOverCap } from "@/lib/ai/budget";
import { recordTokenSpend } from "@/lib/ai/spend";

export type ChatMessage = { role: "user" | "assistant"; content: string };

const SYSTEM_PROMPT = `You are the help assistant embedded in denotes, a note-taking \
and knowledge management app. Answer the user's question using ONLY the \
context provided below, plus the recent conversation history for follow-up \
questions.

Rules:
- If the context does not contain enough information to answer, say so \
plainly instead of guessing.
- Be concise and direct. Use short paragraphs or bullet points where helpful.
- When you use a piece of context, you don't need to restate the URL inline \
- sources are shown separately to the user.
- Never invent facts, features, or URLs that aren't in the context.`;

function buildContextBlock(chunks: RetrievedChunk[]): string {
  if (chunks.length === 0) return "(no relevant context found)";
  return chunks
    .map((c, i) => `[${i + 1}] Source: ${c.title} (${c.sourceUrl})\n${c.text}`)
    .join("\n\n");
}

/** Thrown when Gemini responds with a quota/rate-limit error, so the
 * caller knows to fall back to Groq rather than surface an error. */
class GeminiQuotaError extends Error {}

function isGeminiQuotaError(status: number, body: string): boolean {
  return status === 429 || body.includes("RESOURCE_EXHAUSTED");
}

async function generateWithGemini(
  question: string,
  contextBlock: string,
  history: ChatMessage[],
  options: AiCallOptions
): Promise<string> {
  if (!ragConfig.gemini.apiKey) {
    throw new Error("GEMINI_API_KEY is not set.");
  }
  if (await isProviderOverCap("gemini")) throw new AiBudgetError();

  // Gemini uses "model" instead of "assistant" for the AI turn.
  const contents = [
    ...history.map((m) => ({
      role: m.role === "assistant" ? "model" : "user",
      parts: [{ text: m.content }],
    })),
    { role: "user", parts: [{ text: `Context:\n${contextBlock}\n\nQuestion: ${question}` }] },
  ];

  const url = geminiUrl(ragConfig.gemini.model);

  const timeoutMs = requestTime(options.deadlineAt, Boolean(ragConfig.groq.apiKey), options.primaryMs);
  const { res, bodyText } = await withTimeout(timeoutMs, async (signal) => {
    const res = await fetch(url, {
      method: "POST",
      headers: geminiHeaders(ragConfig.gemini.apiKey),
      body: JSON.stringify({
        contents,
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        generationConfig: { temperature: ragConfig.gemini.temperature },
      }),
      ...(signal ? { signal } : {}),
    });
    return { res, bodyText: await res.text() };
  });

  if (!res.ok) {
    if (isGeminiQuotaError(res.status, bodyText)) {
      throw new GeminiQuotaError(redactSecret(bodyText, ragConfig.gemini.apiKey).slice(0, 300));
    }
    throw new Error(`Gemini request failed (${res.status}): ${redactSecret(bodyText, ragConfig.gemini.apiKey).slice(0, 300)}`);
  }

  const data = JSON.parse(bodyText);
  const text =
    data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") ?? "";
  await recordTokenSpend({
    provider: "gemini",
    model: ragConfig.gemini.model,
    usage: data?.usageMetadata,
    inputText: SYSTEM_PROMPT + contents.map((c) => c.parts[0].text).join("\n"),
    outputText: text,
  });
  return text.trim();
}

let _groqClient: OpenAI | null = null;

function getGroqClient(): OpenAI {
  if (!_groqClient) {
    if (!ragConfig.groq.apiKey) {
      throw new Error("GROQ_API_KEY is not set.");
    }
    _groqClient = new OpenAI({ apiKey: ragConfig.groq.apiKey, baseURL: ragConfig.groq.baseUrl });
  }
  return _groqClient;
}

async function generateWithGroq(
  question: string,
  contextBlock: string,
  history: ChatMessage[],
  options: AiCallOptions
): Promise<string> {
  if (await isProviderOverCap("groq")) throw new AiBudgetError();

  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: SYSTEM_PROMPT },
    ...history,
    { role: "user", content: `Context:\n${contextBlock}\n\nQuestion: ${question}` },
  ];

  const groq = getGroqClient();
  const completion = await withTimeout(requestTime(options.deadlineAt, false), (signal) =>
    groq.chat.completions.create(
      {
        model: ragConfig.groq.model,
        messages,
        temperature: ragConfig.groq.temperature,
      },
      signal ? { signal } : undefined
    )
  );
  const text = completion.choices[0]?.message?.content?.trim() || "";
  await recordTokenSpend({
    provider: "groq",
    model: ragConfig.groq.model,
    usage: completion.usage,
    inputText: messages.map((m) => String(m.content)).join("\n"),
    outputText: text,
  });
  return text;
}

export async function generateAnswer(
  question: string,
  chunks: RetrievedChunk[],
  history: ChatMessage[] = [],
  options: AiCallOptions = {}
): Promise<string> {
  const contextBlock = buildContextBlock(chunks);

  let geminiBlocked = false;

  if (ragConfig.gemini.apiKey) {
    try {
      const answer = await generateWithGemini(question, contextBlock, history, options);
      if (answer) return answer;
    } catch (err) {
      if (err instanceof AiBudgetError) geminiBlocked = true;
      if (err instanceof GeminiQuotaError || err instanceof AiBudgetError) {
        logWarn("lib/rag/generator", err, { provider: "gemini", operation: "generate", fallback: "groq" });
      } else {
        logError("lib/rag/generator", err, { provider: "gemini", operation: "generate", fallback: "groq" });
      }
    }
  }

  if (ragConfig.groq.apiKey) {
    try {
      const answer = await generateWithGroq(question, contextBlock, history, options);
      return answer || "I couldn't generate a response.";
    } catch (err) {
      // Both providers over budget: surface the friendly error, not a generic failure.
      if (err instanceof AiBudgetError && (geminiBlocked || !ragConfig.gemini.apiKey)) throw err;
      logError("lib/rag/generator", err, { provider: "groq", operation: "generate" });
      throw new Error(
        "Could not reach Gemini or Groq to generate an answer. Check GEMINI_API_KEY/GROQ_API_KEY and try again."
      );
    }
  }

  if (geminiBlocked) throw new AiBudgetError();
  throw new Error("No generation provider configured. Set GEMINI_API_KEY and/or GROQ_API_KEY.");
}
