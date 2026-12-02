import type { AiFeature } from "@/types/aiLimits";

export const AI_FEATURES: readonly AiFeature[] = ["interview", "cv", "rag", "audio"];

/** Requests per user per UTC day. */
export const DEFAULT_LIMITS: Record<AiFeature, number> = {
  interview: 60,
  cv: 20,
  rag: 50,
  audio: 30,
};

export const AI_FEATURE_LABELS: Record<AiFeature, string> = {
  interview: "mock interviews",
  cv: "CV analysis",
  rag: "chat",
  audio: "audio notes AI",
};

/** Read at call time so env changes (and tests) apply immediately. */
export function getAiLimit(feature: AiFeature): number {
  const raw = process.env[`AI_LIMIT_${feature.toUpperCase()}_PER_DAY`];
  if (raw === undefined || raw.trim() === "") return DEFAULT_LIMITS[feature];
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return DEFAULT_LIMITS[feature];
  return Math.floor(n) || DEFAULT_LIMITS[feature];
}
