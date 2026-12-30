import type { Collection } from "mongodb";
import client from "@/lib/mongodb";
import { logger } from "@/lib/logger";
import { MAX_AUDIO_SECONDS } from "@/lib/audio/limits";
import type { AiProvider, AiSpendDoc, UsageMethod } from "@/types/aiSpend";
import { getTokenPrice, tokenCostMicroUsd, transcriptionCostMicroUsd } from "./pricing";

const COLLECTION = "ai_spend";
const SCOPE = "lib/ai/spend";

async function getCollection(): Promise<Collection<AiSpendDoc>> {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<AiSpendDoc>(COLLECTION);
}

/** UTC month key, YYYY-MM. */
export function monthKey(now: Date = new Date()): string {
  return now.toISOString().slice(0, 7);
}

export function previousMonthKey(now: Date = new Date()): string {
  return monthKey(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));
}

let indexPromise: Promise<void> | null = null;

/** Creates the unique provider+month index once per process. */
export function ensureAiSpendIndexes(): Promise<void> {
  if (!indexPromise) {
    indexPromise = (async () => {
      const collection = await getCollection();
      await collection.createIndex({ provider: 1, month: 1 }, { unique: true });
    })().catch((error) => {
      indexPromise = null;
      throw error;
    });
  }
  return indexPromise;
}

/** Test helper. */
export function resetAiSpendIndexesForTests(): void {
  indexPromise = null;
}

function isDuplicateKey(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === 11000;
}

interface SpendIncrement {
  costMicroUsd: number;
  inputTokens: number;
  outputTokens: number;
  audioSeconds: number;
  method: UsageMethod;
}

async function incrementSpend(
  provider: AiProvider,
  inc: SpendIncrement,
  now: Date
): Promise<void> {
  await ensureAiSpendIndexes();
  const collection = await getCollection();
  const run = () =>
    collection.updateOne(
      { provider, month: monthKey(now) },
      {
        $inc: {
          costMicroUsd: inc.costMicroUsd,
          requests: 1,
          inputTokens: inc.inputTokens,
          outputTokens: inc.outputTokens,
          audioSeconds: inc.audioSeconds,
          [`methods.${inc.method}`]: 1,
        },
        $set: { updatedAt: now },
      },
      { upsert: true }
    );
  try {
    await run();
  } catch (error) {
    // Two first-time requests can race on the upsert; the loser retries once.
    if (!isDuplicateKey(error)) throw error;
    await run();
  }
}

/** ~4 characters per token. */
export function estimateTokens(text: string | undefined | null): number {
  return Math.ceil((text ?? "").length / 4);
}

export interface TokenUsageInput {
  /** Gemini `usageMetadata`. */
  gemini?: {
    promptTokenCount?: number;
    candidatesTokenCount?: number;
    thoughtsTokenCount?: number;
  } | null;
  /** OpenAI-compatible `usage` (OpenAI chat, Groq). */
  openai?: { prompt_tokens?: number; completion_tokens?: number } | null;
}

function num(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/** Normalizes provider usage into token counts, or undefined if absent or malformed. */
export function readUsage(
  provider: AiProvider,
  usage: unknown
): { input: number; output: number } | undefined {
  if (!usage || typeof usage !== "object") return undefined;
  if (provider === "gemini") {
    const u = usage as Record<string, unknown>;
    const input = num(u.promptTokenCount);
    const candidates = num(u.candidatesTokenCount);
    const thoughts = num(u.thoughtsTokenCount);
    if (input === undefined && candidates === undefined && thoughts === undefined) return undefined;
    return { input: input ?? 0, output: (candidates ?? 0) + (thoughts ?? 0) };
  }
  const u = usage as Record<string, unknown>;
  const input = num(u.prompt_tokens);
  const output = num(u.completion_tokens);
  if (input === undefined && output === undefined) return undefined;
  return { input: input ?? 0, output: output ?? 0 };
}

export interface RecordTokenSpendArgs {
  provider: AiProvider;
  model: string;
  /** Raw usage object from the API (`usageMetadata` for Gemini, `usage` otherwise). */
  usage?: unknown;
  /** Used only when the API returned no usage. */
  inputText?: string;
  outputText?: string;
  now?: Date;
}

/** Records the estimated cost of one successful call. Never throws. */
export async function recordTokenSpend(args: RecordTokenSpendArgs): Promise<void> {
  try {
    const now = args.now ?? new Date();
    const reported = readUsage(args.provider, args.usage);
    const input = reported ? reported.input : estimateTokens(args.inputText);
    const output = reported ? reported.output : estimateTokens(args.outputText);
    const price = getTokenPrice(args.provider, args.model, now);
    await incrementSpend(
      args.provider,
      {
        costMicroUsd: tokenCostMicroUsd(price, input, output),
        inputTokens: input,
        outputTokens: output,
        audioSeconds: 0,
        method: reported ? "reported" : "estimated-text",
      },
      now
    );
  } catch (error) {
    logger.error(SCOPE, "Failed to record AI spend", { provider: args.provider, operation: "recordTokenSpend" }, error);
  }
}

export interface RecordTranscriptionSpendArgs {
  model: string;
  durationSeconds?: number;
  bytes: number;
  now?: Date;
}

/** Records the estimated cost of one successful transcription. Never throws. */
export async function recordTranscriptionSpend(args: RecordTranscriptionSpendArgs): Promise<void> {
  try {
    const now = args.now ?? new Date();
    const known = num(args.durationSeconds);
    const hasDuration = known !== undefined && known > 0;
    const reported = hasDuration ? Math.min(MAX_AUDIO_SECONDS, known as number) : 0;
    // With a reported length the size is only a cross-check, at 32 kbps, a normal speech bitrate.
    const estimated = Math.min(MAX_AUDIO_SECONDS, Math.max(0, args.bytes) / (hasDuration ? 4000 : 2000));
    const seconds = Math.max(reported, estimated);
    await incrementSpend(
      "openai",
      {
        costMicroUsd: transcriptionCostMicroUsd(args.model, seconds),
        inputTokens: 0,
        outputTokens: 0,
        audioSeconds: seconds,
        method: hasDuration && reported >= estimated ? "duration" : "estimated-bytes",
      },
      now
    );
  } catch (error) {
    logger.error(SCOPE, "Failed to record AI spend", { provider: "openai", operation: "recordTranscriptionSpend" }, error);
  }
}

/** Month-to-date micro-USD for a provider (0 if no doc yet). Throws on store errors. */
export async function getMonthSpend(
  provider: AiProvider,
  now: Date = new Date()
): Promise<{ costMicroUsd: number; requests: number }> {
  const collection = await getCollection();
  const doc = await collection.findOne({ provider, month: monthKey(now) });
  return { costMicroUsd: doc?.costMicroUsd ?? 0, requests: doc?.requests ?? 0 };
}

export interface MonthSpendSummary {
  provider: AiProvider;
  costMicroUsd: number;
  requests: number;
  lastMonthMicroUsd: number;
}

/** Current and previous month totals for every provider. */
export async function getMonthSpendSummary(
  providers: readonly AiProvider[],
  now: Date = new Date()
): Promise<MonthSpendSummary[]> {
  const collection = await getCollection();
  const current = monthKey(now);
  const previous = previousMonthKey(now);
  const docs = await collection.find({ month: { $in: [current, previous] } }).toArray();
  return providers.map((provider) => {
    const cur = docs.find((d) => d.provider === provider && d.month === current);
    const prev = docs.find((d) => d.provider === provider && d.month === previous);
    return {
      provider,
      costMicroUsd: cur?.costMicroUsd ?? 0,
      requests: cur?.requests ?? 0,
      lastMonthMicroUsd: prev?.costMicroUsd ?? 0,
    };
  });
}
