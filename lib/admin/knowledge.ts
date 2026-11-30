import type { IngestSummary } from "@/lib/rag/ingest";

/** Pure helpers for the admin Knowledge base section. */

/** One URL per line; trims and drops blanks. */
export function parseUrlLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

export interface HealthDescription {
  state: "connected" | "not_configured" | "unreachable";
  chunks?: number;
  pending?: number;
}

export interface HealthResponseLike {
  ok: boolean;
  body?: unknown;
}

/**
 * Turns a /api/rag/health result (or a network error) into a display state.
 * Pass `{ ok, body }` for a response, or an Error / anything else for a failure.
 */
export function describeHealth(input: HealthResponseLike | Error | unknown): HealthDescription {
  if (!input || input instanceof Error || typeof input !== "object" || !("ok" in input)) {
    return { state: "unreachable" };
  }
  const res = input as HealthResponseLike;
  if (!res.ok) return { state: "unreachable" };
  const body = (res.body ?? {}) as Record<string, unknown>;
  if (body.status === "not_configured" || body.configured === false) {
    return { state: "not_configured" };
  }
  if (body.status === "ok") {
    return {
      state: "connected",
      chunks: typeof body.vectorCount === "number" ? body.vectorCount : undefined,
      pending: typeof body.pendingVectorCount === "number" ? body.pendingVectorCount : undefined,
    };
  }
  return { state: "unreachable" };
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);

export function describeIngestResult(summary: IngestSummary): { text: string; failedUrls: string[] } {
  const text = `Last run: ${summary.fetched} of ${summary.requested} ${plural(
    summary.requested,
    "page",
    "pages"
  )} added, ${summary.chunksStored} ${plural(summary.chunksStored, "chunk", "chunks")} stored`;
  return { text, failedUrls: summary.failedUrls ?? [] };
}
