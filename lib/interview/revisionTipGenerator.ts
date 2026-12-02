/**
 * On-demand revision tip for one weak interview topic, grounded in the
 * candidate's own low-scoring answers. Same Gemini-primary/Groq-fallback
 * shape as lib/interview/insightsGenerator.ts; returns plain text.
 */
import OpenAI from "openai";
import { interviewConfig } from "./config";
import { logError, logWarn } from "@/lib/logger";
import { geminiHeaders, geminiUrl, redactSecret } from "@/lib/ai/gemini";

export interface WeakAnswer {
  question: string;
  answer: string;
  score: number;
}

const SYSTEM_PROMPT = `You are a supportive interview coach. Given one topic a candidate \
struggled with and a few of their low-scoring mock interview answers, write a short revision \
tip: 3-5 sentences of plain text (no markdown, no lists) saying what to revise and one concrete \
way to practise. Only refer to gaps visible in the answers provided - never invent claims.`;

function buildUserPrompt(topic: string, weakAnswers: WeakAnswer[]): string {
  const blocks = weakAnswers.map(
    (w, i) => `Answer ${i + 1} (scored ${w.score}/10)\nQuestion: ${w.question}\nCandidate answer: ${w.answer}`
  );
  return `Topic: ${topic}

${blocks.join("\n\n") || "(no answers available)"}

Write the revision tip.`;
}

class GeminiQuotaError extends Error {}

function isGeminiQuotaError(status: number, body: string): boolean {
  return status === 429 || body.includes("RESOURCE_EXHAUSTED");
}

async function generateWithGemini(userPrompt: string): Promise<string> {
  if (!interviewConfig.gemini.apiKey) {
    throw new Error("GEMINI_API_KEY is not set.");
  }

  const url = geminiUrl(interviewConfig.gemini.model);

  const res = await fetch(url, {
    method: "POST",
    headers: geminiHeaders(interviewConfig.gemini.apiKey),
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: userPrompt }] }],
      systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
      generationConfig: { temperature: interviewConfig.gemini.temperature },
    }),
  });

  const bodyText = await res.text();
  if (!res.ok) {
    if (isGeminiQuotaError(res.status, bodyText)) {
      throw new GeminiQuotaError(redactSecret(bodyText, interviewConfig.gemini.apiKey).slice(0, 300));
    }
    throw new Error(`Gemini request failed (${res.status}): ${redactSecret(bodyText, interviewConfig.gemini.apiKey).slice(0, 300)}`);
  }

  const data = JSON.parse(bodyText);
  const text =
    data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") ?? "";
  return text.trim();
}

let _groqClient: OpenAI | null = null;

function getGroqClient(): OpenAI {
  if (!_groqClient) {
    if (!interviewConfig.groq.apiKey) {
      throw new Error("GROQ_API_KEY is not set.");
    }
    _groqClient = new OpenAI({ apiKey: interviewConfig.groq.apiKey, baseURL: interviewConfig.groq.baseUrl });
  }
  return _groqClient;
}

async function generateWithGroq(userPrompt: string): Promise<string> {
  const completion = await getGroqClient().chat.completions.create({
    model: interviewConfig.groq.model,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
    temperature: interviewConfig.groq.temperature,
  });
  return completion.choices[0]?.message?.content?.trim() || "";
}

export async function generateRevisionTip(input: {
  topic: string;
  weakAnswers: WeakAnswer[];
}): Promise<string> {
  const userPrompt = buildUserPrompt(input.topic, input.weakAnswers);

  if (interviewConfig.gemini.apiKey) {
    try {
      const text = await generateWithGemini(userPrompt);
      if (text) return text;
    } catch (err) {
      if (err instanceof GeminiQuotaError) {
        logWarn("lib/interview/revisionTipGenerator", err, { provider: "gemini", operation: "generate", fallback: "groq" });
      } else {
        logError("lib/interview/revisionTipGenerator", err, { provider: "gemini", operation: "generate", fallback: "groq" });
      }
    }
  }

  if (interviewConfig.groq.apiKey) {
    try {
      const text = await generateWithGroq(userPrompt);
      if (text) return text;
      throw new Error("Empty response from Groq");
    } catch (err) {
      logError("lib/interview/revisionTipGenerator", err, { provider: "groq", operation: "generate" });
      throw new Error(
        "Could not reach Gemini or Groq to generate a tip. Check GEMINI_API_KEY/GROQ_API_KEY and try again."
      );
    }
  }

  throw new Error("No generation provider configured. Set GEMINI_API_KEY and/or GROQ_API_KEY.");
}
