/**
 * Pure helpers for turning a CV into a topic plan and study notes: prompt
 * builders, defensive parsers for model output, and HTML rendering with
 * escaping. No I/O. Model text is never inserted as raw HTML.
 */
import { createHash } from "crypto";
import { normalizeTopicKey } from "@/lib/interview/progress";
import { MAX_CV_TOPICS, MAX_TOPIC_TITLE_CHARS, NOTES_MAX_BULLETS, NOTES_MAX_CHARS } from "./config";
import type { CvItemKind, CvPlanItem } from "./types";

export interface Prompt {
  system: string;
  user: string;
}

export interface ParsedNotes {
  summary: string;
  bullets: string[];
}

export function sha256Hex(text: string): string {
  return createHash("sha256").update(text).digest("hex");
}

const KINDS: CvItemKind[] = ["skill", "technology", "project"];
const MAX_PLANNER_CV_CHARS = 20000;

export function buildPlannerPrompt(resumeText: string): Prompt {
  return {
    system: `You help a candidate prepare for job interviews. From the CV text, pick up to ${MAX_CV_TOPICS} \
distinct study topics: skills, technologies and notable projects the candidate could be asked about. \
Use short, general titles (for example "React", "PostgreSQL indexing", "Payments service project"). \
Never include names, email addresses, phone numbers, addresses, employers' contact details or any other \
personal identifiers. Respond with JSON only: {"items":[{"title":"...","kind":"skill|technology|project"}]}.`,
    user: `CV text:\n"""\n${resumeText.slice(0, MAX_PLANNER_CV_CHARS)}\n"""`,
  };
}

export function buildNotesPrompt(item: Pick<CvPlanItem, "title" | "kind">): Prompt {
  return {
    system: `You write concise interview study notes. For the given topic write a one sentence summary and \
4 to 6 short bullet points covering what to revise and the questions to expect. Keep the whole answer \
under ${NOTES_MAX_CHARS} characters. Plain text only, no markdown, no personal identifiers. \
Respond with JSON only: {"summary":"...","bullets":["..."]}.`,
    user: `Topic: ${item.title}\nKind: ${item.kind}`,
  };
}

function stripFences(raw: string): string {
  const trimmed = String(raw ?? "").trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1] : trimmed;
}

function safeJson(raw: string): unknown {
  try {
    return JSON.parse(stripFences(raw));
  } catch {
    return null;
  }
}

function cleanText(value: unknown, max: number): string {
  return String(value ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max)
    .trim();
}

/**
 * Validates model output into plan items: clamps titles, defaults a bad
 * kind to "skill", dedupes by cvKey, caps at MAX_CV_TOPICS and marks
 * tombstoned keys as skipped.
 */
export function parsePlan(raw: string, dismissedKeys: string[] = []): CvPlanItem[] {
  const data = safeJson(raw) as { items?: unknown } | unknown[] | null;
  const list = Array.isArray(data) ? data : Array.isArray((data as { items?: unknown })?.items) ? (data as { items: unknown[] }).items : [];
  const dismissed = new Set(dismissedKeys);
  const seen = new Set<string>();
  const items: CvPlanItem[] = [];

  for (const entry of list) {
    if (items.length >= MAX_CV_TOPICS) break;
    const rec = (typeof entry === "string" ? { title: entry } : entry) as { title?: unknown; kind?: unknown } | null;
    if (!rec || typeof rec !== "object") continue;
    const title = cleanText(rec.title, MAX_TOPIC_TITLE_CHARS);
    if (!title) continue;
    const cvKey = normalizeTopicKey(title);
    if (!cvKey || seen.has(cvKey)) continue;
    seen.add(cvKey);
    const kind = KINDS.includes(rec.kind as CvItemKind) ? (rec.kind as CvItemKind) : "skill";
    items.push({ cvKey, title, kind, status: dismissed.has(cvKey) ? "skipped" : "pending" });
  }
  return items;
}

/** Validates model output into notes; returns empty bullets when unusable. */
export function parseNotes(raw: string): ParsedNotes {
  const data = safeJson(raw) as { summary?: unknown; bullets?: unknown } | null;
  const summary = cleanText(data?.summary, 300);
  const rawBullets = Array.isArray(data?.bullets) ? (data!.bullets as unknown[]) : [];
  const bullets: string[] = [];
  let total = summary.length;
  for (const b of rawBullets) {
    if (bullets.length >= NOTES_MAX_BULLETS) break;
    const text = cleanText(b, 220);
    if (!text || total + text.length > NOTES_MAX_CHARS) continue;
    bullets.push(text);
    total += text.length;
  }
  return { summary, bullets };
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Tiptap-compatible HTML using only <p> and <ul><li>, all text escaped. */
export function notesToHtml(notes: ParsedNotes): string {
  const parts: string[] = [];
  if (notes.summary) parts.push(`<p>${escapeHtml(notes.summary)}</p>`);
  if (notes.bullets.length > 0) {
    parts.push(`<ul>${notes.bullets.map((b) => `<li><p>${escapeHtml(b)}</p></li>`).join("")}</ul>`);
  }
  return parts.join("");
}
