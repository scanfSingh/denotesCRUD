/**
 * Canonical stored form of topic text. "Whitespace" is the JavaScript `trim()` set; `TopicService` in
 * backend/ applies the same rule. Vectors: backend/src/test/resources/vectors/topic-text.json.
 */
import { sanitizeHtml } from "@/lib/security/sanitizeHtml";

const text = (raw: unknown): string => (typeof raw === "string" ? raw : "");

export function canonicalTitle(raw: unknown): string {
  return text(raw).trim();
}

/** Trimmed again after sanitising, which can leave outer whitespace behind. */
export function canonicalDescription(raw: unknown): string {
  return sanitizeHtml(text(raw).trim()).trim();
}

export function canonicalSubjectId(raw: unknown): string {
  return text(raw).trim();
}
