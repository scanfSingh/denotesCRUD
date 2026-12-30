/**
 * Generation for the cumulative "what to study next" learning plan:
 * given every one of a user's past mock interview feedbacks (strengths,
 * areas to improve, role/skills/difficulty context), ask the LLM to
 * find recurring themes and produce a prioritized list of topics to
 * focus on.
 *
 * Same Gemini-primary/Groq-fallback shape as lib/interview/generator.ts
 * - kept as its own self-contained module rather than shared code,
 * since the prompt/response contract here is different (one-shot
 * aggregate analysis, not a back-and-forth interview turn).
 */
import OpenAI from "openai";
import { interviewConfig } from "./config";
import type { CompletedInterviewSummary } from "./store";
import { normalizeTopicKey } from "./progress";
import type { WeakTopicInput } from "./learningPlan";
import { logError, logWarn } from "@/lib/logger";
import { requestTime, withTimeout, type AiCallOptions } from "@/lib/ai/deadline";
import { geminiHeaders, geminiUrl, redactSecret } from "@/lib/ai/gemini";
import { AiBudgetError, isProviderOverCap } from "@/lib/ai/budget";
import { recordTokenSpend } from "@/lib/ai/spend";

export interface LearningTopic {
  topic: string;
  reason: string;
  priority: "high" | "medium" | "low";
  topicKey: string;
  steps: string[];
  averageScore?: number;
  answerCount?: number;
}

export const MAX_PLAN_ITEMS = 8;
export const MAX_STEPS = 4;

export interface LearningInsights {
  overallSummary: string;
  topics: LearningTopic[];
}

const SYSTEM_PROMPT = `You are a career coach reviewing a candidate's past mock interview \
feedback. You'll be given several past interviews, each with the target role, skills focus, \
difficulty, score, strengths, and areas to improve.

Respond with ONLY a single JSON object, no markdown fences, no extra text:
{"overallSummary": "<2-3 sentence summary of overall progress and recurring patterns>", \
"topics": [{"topic": "<short topic/skill name>", "reason": "<1-2 sentences grounded in the \
feedback, citing what kept coming up>", "priority": "high" | "medium" | "low", "steps": ["<2-4 concrete, actionable study steps>"]}, ...]}

Each topic must have 2 to 4 concrete steps (e.g. a specific exercise, concept to review or \
question type to practise), not generic advice. If weak topics with scores are provided, \
include each of them as a topic with "high" priority, using their sample answers to ground \
the reason and steps. Merge similar or repeated themes into a single topic rather than listing near-duplicates. \
Order topics with "high" priority first. Return at most 8 topics. Only reference things the \
feedback actually said - never invent a weakness that wasn't mentioned.`;

function buildUserPrompt(sessions: CompletedInterviewSummary[], weakTopics: WeakTopicInput[] = []): string {
  const blocks = sessions.map((s, i) => {
    const skills = s.skills.join(", ") || "(none specified)";
    const strengths = s.feedback.strengths.join("; ") || "(none noted)";
    const improvements = s.feedback.improvements.join("; ") || "(none noted)";
    return `Interview ${i + 1} - Role: ${s.role} | Skills: ${skills} | Difficulty: ${s.difficulty} | Score: ${s.feedback.score}/10
Strengths: ${strengths}
Areas to improve: ${improvements}`;
  });

  const weakBlock =
    weakTopics.length > 0
      ? `\n\nMeasured weak topics (per-answer scores out of 10, weakest first):\n${weakTopics
          .map((w) => {
            const samples = w.samples
              .map((x) => `  - Q: ${x.question} | A: ${x.answer} | Score: ${x.score}/10`)
              .join("\n");
            return `Topic: ${w.topic} | Average: ${w.averageScore}/10 over ${w.answerCount} answer(s)\n${samples}`;
          })
          .join("\n")}`
      : "";

  return `Here are the candidate's past mock interviews, most recent first:

${blocks.join("\n\n")}${weakBlock}

Respond with the JSON object described in your instructions.`;
}

const PRIORITY_ORDER = { high: 0, medium: 1, low: 2 } as const;

function parseResult(raw: string, weakTopics: WeakTopicInput[] = []): LearningInsights {
  // Models occasionally wrap JSON in ```json fences despite instructions -
  // strip those before parsing rather than failing outright.
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    return {
      overallSummary: cleaned || "Couldn't generate a summary this time - try again.",
      topics: [],
    };
  }

  const weakByKey = new Map(weakTopics.map((w) => [normalizeTopicKey(w.topic), w]));
  const obj = data as Record<string, unknown>;
  const seen = new Set<string>();
  const topics: LearningTopic[] = [];
  if (Array.isArray(obj.topics)) {
    for (const t of obj.topics as Record<string, unknown>[]) {
      const topic = String(t?.topic || "").trim();
      if (!topic) continue;
      const topicKey = normalizeTopicKey(topic);
      if (seen.has(topicKey)) continue;
      seen.add(topicKey);

      const weak = weakByKey.get(topicKey);
      const priority = weak
        ? "high"
        : (["high", "medium", "low"].includes(String(t?.priority)) ? t.priority : "medium") as
            | "high"
            | "medium"
            | "low";
      const steps = Array.isArray(t?.steps)
        ? (t.steps as unknown[])
            .map((x) => (typeof x === "string" ? x.trim() : ""))
            .filter(Boolean)
            .slice(0, MAX_STEPS)
        : [];
      topics.push({
        topic,
        reason: String(t?.reason || "").trim(),
        priority,
        topicKey,
        steps,
        ...(weak ? { averageScore: weak.averageScore, answerCount: weak.answerCount } : {}),
      });
    }
  }

  topics.sort((a, b) => PRIORITY_ORDER[a.priority] - PRIORITY_ORDER[b.priority]);
  return { overallSummary: String(obj.overallSummary || ""), topics: topics.slice(0, MAX_PLAN_ITEMS) };
}

class GeminiQuotaError extends Error {}

function isGeminiQuotaError(status: number, body: string): boolean {
  return status === 429 || body.includes("RESOURCE_EXHAUSTED");
}

async function generateWithGemini(userPrompt: string, options: AiCallOptions): Promise<string> {
  if (!interviewConfig.gemini.apiKey) {
    throw new Error("GEMINI_API_KEY is not set.");
  }

  if (await isProviderOverCap("gemini")) throw new AiBudgetError();

  const url = geminiUrl(interviewConfig.gemini.model);

  const timeoutMs = requestTime(options.deadlineAt, Boolean(interviewConfig.groq.apiKey), options.primaryMs);
  const { res, bodyText } = await withTimeout(timeoutMs, async (signal) => {
    const res = await fetch(url, {
      method: "POST",
      headers: geminiHeaders(interviewConfig.gemini.apiKey),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
        generationConfig: { temperature: interviewConfig.gemini.temperature },
      }),
      ...(signal ? { signal } : {}),
    });
    return { res, bodyText: await res.text() };
  });

  if (!res.ok) {
    if (isGeminiQuotaError(res.status, bodyText)) {
      throw new GeminiQuotaError(redactSecret(bodyText, interviewConfig.gemini.apiKey).slice(0, 300));
    }
    throw new Error(`Gemini request failed (${res.status}): ${redactSecret(bodyText, interviewConfig.gemini.apiKey).slice(0, 300)}`);
  }

  const data = JSON.parse(bodyText);
  const text =
    data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") ?? "";
  await recordTokenSpend({
    provider: "gemini",
    model: interviewConfig.gemini.model,
    usage: data?.usageMetadata,
    inputText: SYSTEM_PROMPT + userPrompt,
    outputText: text,
  });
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

async function generateWithGroq(userPrompt: string, options: AiCallOptions): Promise<string> {
  if (await isProviderOverCap("groq")) throw new AiBudgetError();

  const groq = getGroqClient();
  const completion = await withTimeout(requestTime(options.deadlineAt, false), (signal) =>
    groq.chat.completions.create(
      {
        model: interviewConfig.groq.model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        temperature: interviewConfig.groq.temperature,
      },
      signal ? { signal } : undefined
    )
  );
  const text = completion.choices[0]?.message?.content?.trim() || "";
  await recordTokenSpend({
    provider: "groq",
    model: interviewConfig.groq.model,
    usage: completion.usage,
    inputText: SYSTEM_PROMPT + userPrompt,
    outputText: text,
  });
  return text;
}

export async function generateLearningInsights(
  sessions: CompletedInterviewSummary[],
  weakTopics: WeakTopicInput[] = [],
  options: AiCallOptions = {}
): Promise<LearningInsights> {
  const userPrompt = buildUserPrompt(sessions, weakTopics);

  let geminiBlocked = false;

  if (interviewConfig.gemini.apiKey) {
    try {
      const raw = await generateWithGemini(userPrompt, options);
      if (raw) return parseResult(raw, weakTopics);
    } catch (err) {
      if (err instanceof AiBudgetError) geminiBlocked = true;
      if (err instanceof GeminiQuotaError || err instanceof AiBudgetError) {
        logWarn("lib/interview/insightsGenerator", err, { provider: "gemini", operation: "generate", fallback: "groq" });
      } else {
        logError("lib/interview/insightsGenerator", err, { provider: "gemini", operation: "generate", fallback: "groq" });
      }
    }
  }

  if (interviewConfig.groq.apiKey) {
    try {
      const raw = await generateWithGroq(userPrompt, options);
      if (raw) return parseResult(raw, weakTopics);
      throw new Error("Empty response from Groq");
    } catch (err) {
      // Both providers over budget: surface the friendly error, not a generic failure.
      if (err instanceof AiBudgetError && (geminiBlocked || !interviewConfig.gemini.apiKey)) throw err;
      logError("lib/interview/insightsGenerator", err, { provider: "groq", operation: "generate" });
      throw new Error(
        "Could not reach Gemini or Groq to generate your learning plan. Check GEMINI_API_KEY/GROQ_API_KEY and try again."
      );
    }
  }

  if (geminiBlocked) throw new AiBudgetError();
  throw new Error("No generation provider configured. Set GEMINI_API_KEY and/or GROQ_API_KEY.");
}
