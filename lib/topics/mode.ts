export type TopicsMode = "view" | "edit";

export const TOPICS_MODE_STORAGE_KEY = "denotes.topics.mode";

/** Returns a valid mode, or null for anything else (including null/undefined). */
export function parseMode(value: string | null | undefined): TopicsMode | null {
  return value === "view" || value === "edit" ? value : null;
}

/**
 * Resolution order: valid URL mode, then valid stored mode, then "edit".
 * When the read-only mode is disabled (`viewEnabled: false`) the page is always "edit".
 */
export function resolveMode(opts: {
  urlMode?: string | null;
  stored?: string | null;
  viewEnabled: boolean;
}): TopicsMode {
  if (!opts.viewEnabled) return "edit";
  return parseMode(opts.urlMode) ?? parseMode(opts.stored) ?? "edit";
}

/** Builds a /topics link, e.g. `/topics?mode=view&shared=1&topicId=abc`. */
export function buildTopicsHref(
  opts: { mode?: TopicsMode; topicId?: string; shared?: boolean } = {}
): string {
  const params = new URLSearchParams();
  if (opts.mode) params.set("mode", opts.mode);
  if (opts.shared) params.set("shared", "1");
  if (opts.topicId) params.set("topicId", opts.topicId);
  const qs = params.toString();
  return qs ? `/topics?${qs}` : "/topics";
}
