import type { Collection } from "mongodb";
import client from "@/lib/mongodb";
import { logger } from "@/lib/logger";
import type { AiFeature } from "@/types/aiLimits";
import {
  AI_BUDGET_ERROR_CODE,
  AI_PROVIDERS,
  type AiProvider,
  type CapSource,
} from "@/types/aiSpend";
import { getMonthSpend } from "./spend";

const SCOPE = "lib/ai/budget";
const COLLECTION = "settings";
const DOC_ID = "aiBudgets";
const CACHE_TTL_MS = 60_000;

export const MIN_CAP_USD = 0;
export const MAX_CAP_USD = 10_000;

/** Built-in monthly caps in USD, used when neither an override nor env is set. */
export const DEFAULT_CAPS: Record<AiProvider, number> = {
  openai: 5,
  gemini: 20,
  groq: 5,
};

const ENV_NAMES: Record<AiProvider, string> = {
  openai: "AI_BUDGET_OPENAI_USD",
  gemini: "AI_BUDGET_GEMINI_USD",
  groq: "AI_BUDGET_GROQ_USD",
};

interface AiBudgetsDoc {
  _id: string;
  caps?: Partial<Record<AiProvider, number>>;
  updatedAt?: Date;
}

async function getCollection(): Promise<Collection<AiBudgetsDoc>> {
  const mongoClient = await client.connect();
  return mongoClient.db().collection<AiBudgetsDoc>(COLLECTION);
}

export function isValidCap(value: unknown): value is number {
  return (
    typeof value === "number" && Number.isFinite(value) && value >= MIN_CAP_USD && value <= MAX_CAP_USD
  );
}

const warnedEnv = new Set<string>();

/** Cap from env: a number 0..10000, or `off` (0). Undefined if unset or invalid. */
function envCap(provider: AiProvider): number | undefined {
  const name = ENV_NAMES[provider];
  const raw = process.env[name];
  if (raw === undefined || raw.trim() === "") return undefined;
  if (raw.trim().toLowerCase() === "off") return 0;
  const n = Number(raw);
  if (!isValidCap(n)) {
    if (!warnedEnv.has(name)) {
      warnedEnv.add(name);
      logger.warn(SCOPE, "Invalid AI budget env value; using built-in default", { env: name });
    }
    return undefined;
  }
  return n;
}

export function getEnvCapSource(provider: AiProvider): { cap: number; source: "env" | "default" } {
  const fromEnv = envCap(provider);
  return fromEnv === undefined
    ? { cap: DEFAULT_CAPS[provider], source: "default" }
    : { cap: fromEnv, source: "env" };
}

type Overrides = Partial<Record<AiProvider, number>>;
let cache: { value: Overrides; at: number } | null = null;

/** Test helper. */
export function resetBudgetCacheForTests(): void {
  cache = null;
  warnedEnv.clear();
}

/** Admin caps, at most 60 s old. Throws when they cannot be read. */
async function loadOverrides(now: number = Date.now()): Promise<Overrides> {
  if (cache && now - cache.at < CACHE_TTL_MS) return cache.value;
  const collection = await getCollection();
  const doc = await collection.findOne({ _id: DOC_ID });
  const value: Overrides = {};
  for (const provider of AI_PROVIDERS) {
    const v = doc?.caps?.[provider];
    if (isValidCap(v)) value[provider] = v;
  }
  cache = { value, at: now };
  return value;
}

async function readOverrides(): Promise<Overrides> {
  try {
    return await loadOverrides();
  } catch (error) {
    logger.warn(SCOPE, "Could not read AI budget overrides", { operation: "readOverrides" }, error);
    // Never fail open to "no cap": last good value, else env/default.
    return cache?.value ?? {};
  }
}

export async function getEffectiveCap(
  provider: AiProvider
): Promise<{ cap: number; source: CapSource }> {
  const overrides = await readOverrides();
  const override = overrides[provider];
  if (override !== undefined) return { cap: override, source: "override" };
  return getEnvCapSource(provider);
}

export async function setCapOverride(provider: AiProvider, cap: number): Promise<void> {
  if (!isValidCap(cap)) throw new Error("Invalid cap");
  const collection = await getCollection();
  await collection.updateOne(
    { _id: DOC_ID },
    { $set: { [`caps.${provider}`]: cap, updatedAt: new Date() } },
    { upsert: true }
  );
  cache = null;
}

export async function clearCapOverride(provider: AiProvider): Promise<void> {
  const collection = await getCollection();
  await collection.updateOne(
    { _id: DOC_ID },
    { $unset: { [`caps.${provider}`]: "" }, $set: { updatedAt: new Date() } },
    { upsert: true }
  );
  cache = null;
}

/**
 * True when month-to-date spend is at or over the cap (cap 0 always blocks).
 * If the spend read fails it fails open with a warning: the daily limit
 * already fails closed on the same database.
 */
export async function isProviderOverCap(
  provider: AiProvider,
  now: Date = new Date()
): Promise<boolean> {
  const { cap } = await getEffectiveCap(provider);
  if (cap <= 0) return true;
  try {
    const { costMicroUsd } = await getMonthSpend(provider, now);
    return costMicroUsd >= cap * 1_000_000;
  } catch (error) {
    logger.warn(SCOPE, "Could not read AI spend; allowing call", { provider, operation: "isProviderOverCap" }, error);
    return false;
  }
}

function hasApiKey(provider: AiProvider): boolean {
  const name =
    provider === "openai" ? "OPENAI_API_KEY" : provider === "gemini" ? "GEMINI_API_KEY" : "GROQ_API_KEY";
  return Boolean(process.env[name]);
}

/** Providers a feature can use that have an API key configured. */
export function providersForFeature(feature: AiFeature): AiProvider[] {
  const candidates: AiProvider[] = feature === "audio" ? ["openai"] : ["gemini", "groq"];
  return candidates.filter(hasApiKey);
}

/** Which of the feature's configured providers are still under their cap. */
export async function getProviderAvailability(
  feature: AiFeature,
  now: Date = new Date()
): Promise<Partial<Record<AiProvider, boolean>>> {
  const out: Partial<Record<AiProvider, boolean>> = {};
  for (const provider of providersForFeature(feature)) {
    out[provider] = !(await isProviderOverCap(provider, now));
  }
  return out;
}

export type ConfirmedProviders =
  | { ok: true; providers: AiProvider[] }
  | { ok: false; reason: "over-cap" | "unreadable" | "none" };

/**
 * Providers with a key whose cap and spend were both read and are under the
 * cap. Unlike isProviderOverCap, a failed read never counts as allowed.
 * Never throws.
 */
export async function getConfirmedProviders(
  feature: AiFeature,
  now: Date = new Date()
): Promise<ConfirmedProviders> {
  const candidates = providersForFeature(feature);
  if (candidates.length === 0) return { ok: false, reason: "none" };

  let overrides: Overrides;
  try {
    overrides = await loadOverrides();
  } catch (error) {
    logger.warn(SCOPE, "Could not read AI budget overrides", { operation: "getConfirmedProviders" }, error);
    return { ok: false, reason: "unreadable" };
  }

  const providers: AiProvider[] = [];
  let unreadable = false;
  for (const provider of candidates) {
    const cap = overrides[provider] ?? getEnvCapSource(provider).cap;
    if (cap <= 0) continue;
    try {
      const { costMicroUsd } = await getMonthSpend(provider, now);
      if (!Number.isFinite(costMicroUsd)) unreadable = true;
      else if (costMicroUsd < cap * 1_000_000) providers.push(provider);
    } catch (error) {
      unreadable = true;
      logger.warn(SCOPE, "Could not read AI spend", { provider, operation: "getConfirmedProviders" }, error);
    }
  }
  if (providers.length > 0) return { ok: true, providers };
  return { ok: false, reason: unreadable ? "unreadable" : "over-cap" };
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function nextUtcMonthStart(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1));
}

export function aiBudgetMessage(now: Date = new Date()): string {
  const next = nextUtcMonthStart(now);
  return `AI features are paused for the rest of the month. Please try again after 1 ${MONTH_NAMES[next.getUTCMonth()]}.`;
}

export class AiBudgetError extends Error {
  readonly code = AI_BUDGET_ERROR_CODE;
  readonly resetsAt: Date;
  constructor(now: Date = new Date()) {
    super(aiBudgetMessage(now));
    this.name = "AiBudgetError";
    this.resetsAt = nextUtcMonthStart(now);
  }
}

/**
 * Throws AiBudgetError when every provider the feature needs is over its cap.
 * Providers without an API key are ignored. Admins are not exempt.
 */
export async function enforceAiBudget(feature: AiFeature, now: Date = new Date()): Promise<void> {
  const availability = await getProviderAvailability(feature, now);
  const providers = Object.keys(availability) as AiProvider[];
  if (providers.length === 0) return;
  if (providers.every((p) => availability[p] === false)) throw new AiBudgetError(now);
}
