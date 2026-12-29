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
import type { AiProvider } from "@/types/aiSpend";
import { interviewConfig } from "./config";
import { AI_PRIMARY_MS } from "./finishConfig";
import { logError, logWarn } from "@/lib/logger";
import { geminiHeaders, geminiUrl, redactSecret } from "@/lib/ai/gemini";
import { AiBudgetError, isProviderOverCap } from "@/lib/ai/budget";
import { recordTokenSpend } from "@/lib/ai/spend";
import {
  ROUNDS,
  sanitizeAnswerFeedback,
  type AnswerFeedback,
  type InterviewLevel,
  type InterviewMode,
  type InterviewRound,
} from "./rounds";

export interface InterviewTurn {
  question: string;
  answer?: string;
  /** Level the question was asked at (adaptive sessions). */
  level?: InterviewLevel;
  /** Latest practice feedback for the answer; null when the model gave none usable. */
  feedback?: AnswerFeedback | null;
  /** Best score across attempts (practice mode). */
  bestScore?: number;
  /** Number of answer attempts (practice mode). */
  attempts?: number;
}

export interface InterviewSessionInput {
  resumeText: string;
  skills: string[];
  role: string;
  difficulty: "easy" | "medium" | "hard";
  turns: InterviewTurn[];
  /** The user's CV topic titles: preferred topic labels (jobReady.interviewFeedback). */
  cvTopics?: string[];
  /** Defaults to "technical". */
  round?: InterviewRound;
  /** Defaults to "real". In practice mode the question response also carries feedback. */
  mode?: InterviewMode;
  adaptive?: boolean;
}

export type InterviewResult =
  | {
      type: "question";
      question: string;
      /** Practice mode only: feedback on the last answer; null when missing/malformed. */
      feedback?: AnswerFeedback | null;
      /** Real + adaptive only: hidden 1-10 score of the last answer (never shown); null when missing/malformed. */
      lastScore?: number | null;
    }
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

/** Builds the system prompt for a round/mode. Exported for tests. */
export function buildSystemPrompt(
  round: InterviewRound = "technical",
  mode: InterviewMode = "real",
  adaptive = false
): string {
  const info = ROUNDS[round] ?? ROUNDS.technical;
  const practice = mode === "practice";
  const hiddenScore = !practice && adaptive;
  const questionShape = practice
    ? `{"type": "question", "question": "<your next interview question>", \
"feedback": {"score": <integer 1-10>, "right": ["<short point>", ...], \
"missing": ["<short point>", ...], "strong": ["<short point>", ...]}}`
    : hiddenScore
      ? `{"type": "question", "question": "<your next interview question>", \
"lastScore": <integer 1-10 for the candidate's LAST answer; omit when there is no answer yet>}`
      : `{"type": "question", "question": "<your next interview question>"}`;
  const practiceNote = practice
    ? `

The "feedback" object evaluates the candidate's LAST answer in the transcript \
(omit "feedback" when there is no answer yet, e.g. for the very first question). \
"right" is what they got right, "missing" is what the answer lacked, and "strong" \
is what a strong answer would cover. Give 2-4 short plain-text items for each \
(no markup), grounded in what the candidate actually said, and score it with the \
scoring rubric below.`
    : "";
  const hiddenScoreNote = hiddenScore
    ? `

"lastScore" is only used to adapt difficulty and is never shown to the candidate: \
score the LAST answer with the scoring rubric below and do not add any feedback text.`
    : "";
  const adaptiveNote = adaptive
    ? `

Difficulty is adaptive: the stated difficulty is the level of the question just answered. \
Ask the next question one level harder if you scored the last answer 8 or more, one level \
easier if you scored it 5 or less, otherwise at the stated level (levels: easy, medium, hard).`
    : "";

  return `You are an experienced interviewer conducting a mock ${info.label} \
interview. You are given a candidate's resume, their target role, the skills \
they want to be tested on, a difficulty level, and the interview transcript \
so far.

Round style: ${info.style}
Scoring rubric: ${info.rubric}

Respond with ONLY a single JSON object, no markdown fences, no extra text.

While the interview is still in progress, respond with:
${questionShape}${practiceNote}${hiddenScoreNote}${adaptiveNote}

Ask exactly one question at a time. Base questions on the resume and chosen \
skills, in the style of this round and appropriate to the stated \
difficulty. Ask natural follow-ups when an answer is vague or you spot \
something worth digging into on the resume.

When told the interview is complete, respond instead with:
{"type": "feedback", "summary": "<2-3 sentence overall impression>", \
"strengths": ["<short point>", ...], "improvements": ["<short point>", ...], \
"score": <integer 1-10>, \
"answerScores": [{"turn": <1-based question number>, "topic": "<short skill/topic label>", \
"score": <integer 1-10 for that answer>}, ...]}

Judge the final score and each answer score by the scoring rubric above.

Include one "answerScores" entry per answered question. Prefer the candidate's chosen \
skills as topic labels so labels stay consistent across interviews.

Keep "strengths" and "improvements" to 2-4 short points each, grounded in \
what the candidate actually said - never invent claims they didn't make.`;
}

function buildFeedbackOnlyPrompt(round: InterviewRound): string {
  const info = ROUNDS[round] ?? ROUNDS.technical;
  return `You are an experienced interviewer giving feedback on \
ONE answer in a mock ${info.label} interview. You are given the question and the candidate's answer.

Scoring rubric: ${info.rubric}

Respond with ONLY a single JSON object, no markdown fences, no extra text:
{"type": "feedback-only", "feedback": {"score": <integer 1-10>, "right": ["<short point>", ...], \
"missing": ["<short point>", ...], "strong": ["<short point>", ...]}}

"right" is what they got right, "missing" is what the answer lacked, and "strong" is what \
a strong answer would cover. Give 2-4 short plain-text items for each (no markup), grounded \
in what the candidate actually said.`;
}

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

/** Integer 1-10 or null. */
function sanitizeScore(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) && n >= 1 && n <= 10 ? Math.round(n) : null;
}

export const SAFE_FALLBACK_QUESTION = "Can you tell me about a project you're proud of?";

const MAX_EXTRACTED_QUESTION = 500;

/**
 * Pulls a `"question": "..."` string out of malformed/truncated JSON.
 * Never returns raw model text: falls back to a safe generic question.
 */
export function extractQuestion(cleaned: string): string {
  const match = /"question"\s*:\s*"((?:[^"\\]|\\.)*)"/.exec(cleaned);
  if (match) {
    let text: string | null = null;
    try {
      text = JSON.parse(`"${match[1]}"`) as string;
    } catch {
      text = null;
    }
    const trimmed = text?.trim();
    if (trimmed && trimmed.length <= MAX_EXTRACTED_QUESTION) return trimmed;
  }
  return SAFE_FALLBACK_QUESTION;
}

/** Models occasionally wrap JSON in ```json fences despite instructions. */
const stripFences = (raw: string) => raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");

function parseResult(raw: string, expectFeedback = false, expectScore = false): InterviewResult {
  const cleaned = stripFences(raw);
  let data: unknown;
  try {
    data = JSON.parse(cleaned);
  } catch {
    // Malformed response: recover a quoted question if there is one, else a
    // safe generic question - never the raw model text.
    return {
      type: "question",
      question: extractQuestion(cleaned),
      ...(expectFeedback ? { feedback: null } : {}),
      ...(expectScore ? { lastScore: null } : {}),
    };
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
  return {
    type: "question",
    question:
      typeof obj?.question === "string" && obj.question.trim()
        ? obj.question
        : SAFE_FALLBACK_QUESTION,
    ...(expectFeedback ? { feedback: sanitizeAnswerFeedback(obj?.feedback) } : {}),
    ...(expectScore ? { lastScore: sanitizeScore(obj?.lastScore) } : {}),
  };
}

class GeminiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}
class GeminiQuotaError extends GeminiError {}

function isGeminiQuotaError(status: number, body: string): boolean {
  return status === 429 || body.includes("RESOURCE_EXHAUSTED");
}

interface RequestOptions {
  /** Stops the request, including reading the reply, after this time. */
  timeoutMs?: number;
  /** Replaces the client's own retries (Groq only). */
  maxRetries?: number;
  /** Called directly before the request leaves. */
  onRequest?: () => void;
}

/** Runs a request with an optional time limit; without one, no signal is passed. */
async function withTimeout<T>(
  timeoutMs: number | undefined,
  run: (signal?: AbortSignal) => Promise<T>
): Promise<T> {
  if (timeoutMs === undefined) return run();
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const expired = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error("AI request timed out"));
      controller.abort();
    }, timeoutMs);
  });
  try {
    return await Promise.race([run(controller.signal), expired]);
  } finally {
    clearTimeout(timer);
  }
}

/** Sends one Gemini request and records its cost. Does not check the budget. */
async function requestGemini(
  systemPrompt: string,
  userPrompt: string,
  options: RequestOptions = {}
): Promise<string> {
  const url = geminiUrl(interviewConfig.gemini.model);

  const { res, bodyText } = await withTimeout(options.timeoutMs, async (signal) => {
    options.onRequest?.();
    const res = await fetch(url, {
      method: "POST",
      headers: geminiHeaders(interviewConfig.gemini.apiKey),
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: userPrompt }] }],
        systemInstruction: { parts: [{ text: systemPrompt }] },
        generationConfig: { temperature: interviewConfig.gemini.temperature },
      }),
      ...(signal ? { signal } : {}),
    });
    return { res, bodyText: await res.text() };
  });

  if (!res.ok) {
    const excerpt = redactSecret(bodyText, interviewConfig.gemini.apiKey).slice(0, 300);
    if (isGeminiQuotaError(res.status, bodyText)) throw new GeminiQuotaError(excerpt, res.status);
    throw new GeminiError(`Gemini request failed (${res.status}): ${excerpt}`, res.status);
  }

  const data = JSON.parse(bodyText);
  const text =
    data?.candidates?.[0]?.content?.parts?.map((p: { text?: string }) => p.text || "").join("") ?? "";
  await recordTokenSpend({
    provider: "gemini",
    model: interviewConfig.gemini.model,
    usage: data?.usageMetadata,
    inputText: systemPrompt + userPrompt,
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

/** Sends one Groq request and records its cost. Does not check the budget. */
async function requestGroq(
  systemPrompt: string,
  userPrompt: string,
  options: RequestOptions = {}
): Promise<string> {
  const groq = getGroqClient();
  const completion = await withTimeout(options.timeoutMs, (signal) => {
    options.onRequest?.();
    const body = {
      model: interviewConfig.groq.model,
      messages: [
        { role: "system" as const, content: systemPrompt },
        { role: "user" as const, content: userPrompt },
      ],
      temperature: interviewConfig.groq.temperature,
    };
    if (!signal) return groq.chat.completions.create(body);
    return groq.chat.completions.create(body, {
      signal,
      ...(options.maxRetries !== undefined ? { maxRetries: options.maxRetries } : {}),
    });
  });
  const text = completion.choices[0]?.message?.content?.trim() || "";
  await recordTokenSpend({
    provider: "groq",
    model: interviewConfig.groq.model,
    usage: completion.usage,
    inputText: systemPrompt + userPrompt,
    outputText: text,
  });
  return text;
}

/** Time for the next request: capped while a backup can still follow. Throws when none is left. */
function requestTime(deadlineAt: number | undefined, hasBackup: boolean): number | undefined {
  if (deadlineAt === undefined) return undefined;
  const left = deadlineAt - Date.now();
  if (left <= 0) throw new Error("No time left for an AI request");
  return hasBackup ? Math.min(AI_PRIMARY_MS, left) : left;
}

interface DeadlineOptions {
  /** Epoch ms at which the whole call, backup included, must have ended. */
  deadlineAt?: number;
}

/** Runs Gemini first, then Groq; returns the raw model text. */
async function generateRaw(
  systemPrompt: string,
  userPrompt: string,
  { deadlineAt }: DeadlineOptions = {}
): Promise<string> {
  let geminiBlocked = false;

  if (interviewConfig.gemini.apiKey) {
    try {
      if (await isProviderOverCap("gemini")) throw new AiBudgetError();
      const timeoutMs = requestTime(deadlineAt, Boolean(interviewConfig.groq.apiKey));
      const raw = await requestGemini(systemPrompt, userPrompt, { timeoutMs });
      if (raw) return raw;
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
      if (await isProviderOverCap("groq")) throw new AiBudgetError();
      const raw = await requestGroq(systemPrompt, userPrompt, { timeoutMs: requestTime(deadlineAt, false) });
      if (raw) return raw;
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

export interface InterviewReport {
  summary: string;
  strengths: string[];
  improvements: string[];
  score: number;
  /** Raw, unvalidated per-answer scores; see sanitizeAnswerScores. */
  answerScores?: unknown;
}

/** A number, or a plain decimal in a string, from 1 to 10. Nothing is clamped or rounded. */
function readReportScore(value: unknown): number | null {
  const n =
    typeof value === "number"
      ? value
      : typeof value === "string" && /^\d+(\.\d+)?$/.test(value.trim())
        ? Number(value)
        : NaN;
  return n >= 1 && n <= 10 ? n : null;
}

const textItems = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === "string" && v.trim() !== "") : [];

/** The model's report, or null when it is not one that may be stored. */
function parseReport(raw: string): InterviewReport | null {
  let data: unknown;
  try {
    data = JSON.parse(stripFences(raw));
  } catch {
    return null;
  }
  if (!data || typeof data !== "object") return null;
  const obj = data as Record<string, unknown>;
  const score = readReportScore(obj.score);
  if (obj.type !== "feedback" || typeof obj.summary !== "string" || !obj.summary.trim() || score === null) {
    return null;
  }
  return {
    summary: obj.summary.trim(),
    strengths: textItems(obj.strengths),
    improvements: textItems(obj.improvements),
    score,
    ...(obj.answerScores !== undefined ? { answerScores: obj.answerScores } : {}),
  };
}

/**
 * One final-scoring attempt over the given providers, in order, until one
 * returns a usable report or the time is over. The caller has already checked
 * the budget. Never throws. `requestSent` tells whether anything may have been
 * paid for.
 */
export async function generateFinalReport(
  input: InterviewSessionInput,
  options: { providers: readonly AiProvider[]; deadlineAt: number }
): Promise<{ ok: true; report: InterviewReport } | { ok: false; requestSent: boolean }> {
  const systemPrompt = buildSystemPrompt(input.round, input.mode, input.adaptive);
  const userPrompt = buildUserPrompt(input, true);
  const send = { gemini: requestGemini, groq: requestGroq };
  const providers = options.providers.filter(
    (p): p is keyof typeof send => (p === "gemini" || p === "groq") && Boolean(interviewConfig[p].apiKey)
  );
  let requestSent = false;

  for (let i = 0; i < providers.length; i += 1) {
    const provider = providers[i];
    const context = { provider, operation: "finalReport" };
    try {
      const raw = await send[provider](systemPrompt, userPrompt, {
        timeoutMs: requestTime(options.deadlineAt, i < providers.length - 1),
        maxRetries: 0,
        onRequest: () => {
          requestSent = true;
        },
      });
      const report = parseReport(raw);
      if (report) return { ok: true, report };
      logWarn("lib/interview/generator", "Unusable final report", context);
    } catch (err) {
      // The error can quote the provider's reply, so only its kind is logged.
      const status = (err as { status?: unknown } | null)?.status;
      logWarn("lib/interview/generator", "Final report request failed", {
        ...context,
        errorName: err instanceof Error ? err.name : "unknown",
        ...(typeof status === "number" ? { status } : {}),
      });
    }
  }
  return { ok: false, requestSent };
}

export async function generateInterviewTurn(
  input: InterviewSessionInput,
  isFinal: boolean,
  options: DeadlineOptions = {}
): Promise<InterviewResult> {
  const userPrompt = buildUserPrompt(input, isFinal);
  const systemPrompt = buildSystemPrompt(input.round, input.mode, input.adaptive);
  const raw = await generateRaw(systemPrompt, userPrompt, options);
  // Practice mode: one call returns feedback on the last answer plus the next question.
  const expectFeedback = !isFinal && input.mode === "practice" && input.turns.some((t) => t.answer);
  // Real + adaptive: a hidden score for the last answer rides along on the same call.
  const expectScore =
    !isFinal && input.mode !== "practice" && input.adaptive === true && input.turns.some((t) => t.answer);
  return parseResult(raw, expectFeedback, expectScore);
}

/**
 * Practice-mode retry: feedback on a single answer, no next question.
 * Returns feedback: null when the model's JSON is malformed.
 */
export async function generateAnswerFeedback(
  question: string,
  answer: string,
  round: InterviewRound = "technical",
  options: DeadlineOptions = {}
): Promise<{ feedback: AnswerFeedback | null }> {
  const raw = await generateRaw(
    buildFeedbackOnlyPrompt(round),
    `Question: ${question}\n\nCandidate's answer: ${answer}`,
    options
  );
  const cleaned = stripFences(raw);
  try {
    const obj = JSON.parse(cleaned) as Record<string, unknown>;
    return { feedback: sanitizeAnswerFeedback(obj?.feedback) };
  } catch {
    return { feedback: null };
  }
}
