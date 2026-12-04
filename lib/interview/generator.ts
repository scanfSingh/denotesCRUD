/**
 * Generation for the mock interview feature: given a candidate's
 * resume, chosen skills/role/difficulty, and the Q&A so far, ask the
 * LLM either for the next interview question or - once the interview
 * is done - a final written evaluation.
 *
 * Same Gemini-primary/Groq-fallback shape as lib/rag/generator.ts
 * (kept as a separate, self-contained module rather than shared code,
 * since the prompt/response contract here is completely different -
 * structured JSON turns, not a grounded chat answer).
 */
import OpenAI from "openai";
import { interviewConfig } from "./config";
import { logError, logWarn } from "@/lib/logger";
import { geminiHeaders, geminiUrl, redactSecret } from "@/lib/ai/gemini";
import { AiBudgetError, isProviderOverCap } from "@/lib/ai/budget";
import { recordTokenSpend } from "@/lib/ai/spend";

export interface InterviewTurn {
  question: string;
  answer?: string;
}

export interface InterviewSessionInput {
  resumeText: string;
  skills: string[];
  role: string;
  difficulty: "easy" | "medium" | "hard";
  turns: InterviewTurn[];
  /** The user's CV topic titles: preferred topic labels (jobReady.interviewFeedback). */
  cvTopics?: string[];
}

export type InterviewResult =
  | { type: "question"; question: string }
  | {
      type: "feedback";
      summary: string;
      strengths: string[];
      improvements: string[];
      score: number;
      /** Raw, unvalidated per-answer scores; see sanitizeAnswerScores. */
      answerScores?: unknown;
    };

/** Max answers asked to carry per-answer feedback/tip in the final evaluation. */
const MAX_FEEDBACK_ANSWERS = 12;

const SYSTEM_PROMPT = `You are an experienced technical interviewer conducting a mock \
interview. You are given a candidate's resume, their target role, the skills \
they want to be tested on, a difficulty level, and the interview transcript \
so far.

Respond with ONLY a single JSON object, no markdown fences, no extra text.

While the interview is still in progress, respond with:
{"type": "question", "question": "<your next interview question>"}

Ask exactly one question at a time. Base questions on the resume and chosen \
skills - mix behavioral and technical questions appropriate to the stated \
difficulty. Ask natural follow-ups when an answer is vague or you spot \
something worth digging into on the resume.

When told the interview is complete, respond instead with:
{"type": "feedback", "summary": "<2-3 sentence overall impression>", \
"strengths": ["<short point>", ...], "improvements": ["<short point>", ...], \
"score": <integer 1-10>, \
"answerScores": [{"turn": <1-based question number>, "topic": "<short skill/topic label>", \
"score": <integer 1-10 for that answer>}, ...]}

Include one "answerScores" entry per answered question. Prefer the candidate's chosen \
skills as topic labels so labels stay consistent across interviews.

Keep "strengths" and "improvements" to 2-4 short points each, grounded in \
what the candidate actually said - never invent claims they didn't make.`;

function buildUserPrompt(input: InterviewSessionInput, isFinal: boolean): string {
  const transcript = input.turns.length
    ? input.turns
        .map(
          (t, i) =>
            `Q${i + 1}: ${t.question}\n${t.answer ? `A${i + 1}: ${t.answer}` : "(no answer yet)"}`
        )
        .join("\n\n")
    : "(interview hasn't started yet)";

  const cvTopics = (input.cvTopics ?? []).filter(Boolean);
  const preferredLabels = cvTopics.length
    ? `\nPreferred topic labels (the candidate's CV topics): ${cvTopics.join(" | ")}\n` +
      (isFinal
        ? `For each "answerScores" entry, use one of these labels verbatim as "topic" when the answer fits it; otherwise use a short label of your own.\n` +
          `For at most the ${MAX_FEEDBACK_ANSWERS} lowest-scoring answers, also include "feedback" (one sentence on what was missing or wrong) and "tip" (one sentence on how to improve), each at most 160 characters, plain text, no markup. Omit them for the other answers.\n`
        : `When it fits, ask about these topics.\n`)
    : "";

  return `Target role: ${input.role || "Software Engineer"}
Difficulty: ${input.difficulty}
Skills to focus on: ${input.skills.join(", ") || "(none specified - infer from resume)"}
${preferredLabels}
Resume:
${input.resumeText}

Transcript so far:
${transcript}

${isFinal
    ? "The interview is now complete. Respond with the final feedback JSON object."
    : "Respond with the next question JSON object."}`;
}

function parseResult(raw: string): InterviewResult {
  // Models occasionally wrap JSON in ```json fences despite instructions -
  // strip those before parsing rather than failing outright.
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    // Fall back to treating the raw text as a question so a slightly
    // malformed response doesn't just break the interview.
    return { type: "question", question: cleaned || "Can you tell me about a project you're proud of?" };
  }

  const obj = data as Record<string, unknown>;
  if (obj?.type === "feedback") {
    return {
      type: "feedback",
      summary: String(obj.summary || ""),
      strengths: Array.isArray(obj.strengths) ? obj.strengths.map(String) : [],
      improvements: Array.isArray(obj.improvements) ? obj.improvements.map(String) : [],
      score: Number(obj.score) || 0,
      ...(obj.answerScores !== undefined ? { answerScores: obj.answerScores } : {}),
    };
  }
  return { type: "question", question: String(obj?.question || cleaned) };
}

class GeminiQuotaError extends Error {}

function isGeminiQuotaError(status: number, body: string): boolean {
  return status === 429 || body.includes("RESOURCE_EXHAUSTED");
}

async function generateWithGemini(userPrompt: string): Promise<string> {
  if (!interviewConfig.gemini.apiKey) {
    throw new Error("GEMINI_API_KEY is not set.");
  }

  if (await isProviderOverCap("gemini")) throw new AiBudgetError();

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

async function generateWithGroq(userPrompt: string): Promise<string> {
  if (await isProviderOverCap("groq")) throw new AiBudgetError();

  const completion = await getGroqClient().chat.completions.create({
    model: interviewConfig.groq.model,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      { role: "user", content: userPrompt },
    ],
    temperature: interviewConfig.groq.temperature,
  });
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

export async function generateInterviewTurn(
  input: InterviewSessionInput,
  isFinal: boolean
): Promise<InterviewResult> {
  const userPrompt = buildUserPrompt(input, isFinal);

  let geminiBlocked = false;

  if (interviewConfig.gemini.apiKey) {
    try {
      const raw = await generateWithGemini(userPrompt);
      if (raw) return parseResult(raw);
    } catch (err) {
      if (err instanceof AiBudgetError) geminiBlocked = true;
      if (err instanceof GeminiQuotaError || err instanceof AiBudgetError) {
        logWarn("lib/interview/generator", err, { provider: "gemini", operation: "generate", fallback: "groq" });
      } else {
        logError("lib/interview/generator", err, { provider: "gemini", operation: "generate", fallback: "groq" });
      }
    }
  }

  if (interviewConfig.groq.apiKey) {
    try {
      const raw = await generateWithGroq(userPrompt);
      if (raw) return parseResult(raw);
      throw new Error("Empty response from Groq");
    } catch (err) {
      // Both providers over budget: surface the friendly error, not a generic failure.
      if (err instanceof AiBudgetError && (geminiBlocked || !interviewConfig.gemini.apiKey)) throw err;
      logError("lib/interview/generator", err, { provider: "groq", operation: "generate" });
      throw new Error(
        "Could not reach Gemini or Groq to continue the interview. Check GEMINI_API_KEY/GROQ_API_KEY and try again."
      );
    }
  }

  if (geminiBlocked) throw new AiBudgetError();
  throw new Error("No generation provider configured. Set GEMINI_API_KEY and/or GROQ_API_KEY.");
}
