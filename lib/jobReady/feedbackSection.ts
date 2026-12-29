/**
 * Pure helpers for the "Interview feedback" section appended to CV topic
 * descriptions. Tiptap's StarterKit drops unknown elements, `data-*`
 * attributes and comments on the first user save, so the markers are visible
 * heading text built only from h2, h3, p, ul/li and hr:
 *
 *   <hr><h2>Interview feedback</h2>
 *   <h3>Mock interview, 28 Nov 2026 (ref 1a2b3c4d5e6f)</h3>
 *   <p>Average score 5.5/10 across 2 answers.</p>
 *   <ul><li><p>Feedback: ...</p></li><li><p>Tip: ...</p></li></ul>
 *
 * The writer only ever touches the nodes it can identify (the section
 * heading, the ref headings and the average/list that directly follow them);
 * every other character of the description is preserved verbatim.
 */
import { escapeHtml, sha256Hex } from "./cvPlanner";

export const FEEDBACK_HEADING = "Interview feedback";
export const MAX_FEEDBACK_SESSIONS = 5;
export const MAX_ANSWERS_PER_BLOCK = 3;
export const MAX_FEEDBACK_STRING = 200;

const REF_RE = /\(ref ([0-9a-f]{12})\)$/;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

// --- Parsing ---------------------------------------------------------------

const VOID_TAGS = new Set(["hr", "br", "img", "input", "meta", "link", "source", "wbr"]);
const TOKEN_RE = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][a-zA-Z0-9]*)\b[^>]*?(\/?)>/g;

interface RootNode {
  html: string;
  /** Lower-case tag name for an element, "" for text/comment chunks. */
  tag: string;
  text: string;
}

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'")
    .replace(/&amp;/g, "&");
}

function plainText(html: string): string {
  return decodeEntities(html.replace(/<[^>]*>/g, "")).replace(/\s+/g, " ").trim();
}

/** Splits HTML into root-level chunks whose concatenation is exactly the input. */
function splitRootNodes(html: string): RootNode[] {
  const nodes: RootNode[] = [];
  let depth = 0;
  let nodeStart = 0;
  let rootTag = "";
  const flushText = (end: number) => {
    if (end > nodeStart) nodes.push({ html: html.slice(nodeStart, end), tag: "", text: plainText(html.slice(nodeStart, end)) });
  };

  TOKEN_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = TOKEN_RE.exec(html))) {
    const tokenStart = m.index;
    const tokenEnd = tokenStart + m[0].length;
    if (m[0].startsWith("<!--")) continue; // comments never open or close a node
    const closing = m[1] === "/";
    const name = m[2].toLowerCase();
    const selfClosing = m[3] === "/" || VOID_TAGS.has(name);

    if (depth === 0) {
      if (closing) continue; // stray closing tag: leave it inside the text chunk
      flushText(tokenStart);
      nodeStart = tokenStart;
      rootTag = name;
      if (selfClosing) {
        nodes.push({ html: html.slice(tokenStart, tokenEnd), tag: name, text: "" });
        nodeStart = tokenEnd;
      } else depth = 1;
    } else if (closing) {
      depth -= 1;
      if (depth === 0) {
        const chunk = html.slice(nodeStart, tokenEnd);
        nodes.push({ html: chunk, tag: rootTag, text: plainText(chunk) });
        nodeStart = tokenEnd;
      }
    } else if (!selfClosing) depth += 1;
  }
  // Trailing text, or an unterminated element: keep verbatim as an opaque chunk.
  if (nodeStart < html.length) {
    const chunk = html.slice(nodeStart);
    nodes.push({ html: chunk, tag: depth === 0 ? "" : rootTag, text: plainText(chunk) });
  }
  return nodes;
}

const join = (nodes: RootNode[]) => nodes.map((n) => n.html).join("");
const isBlank = (n: RootNode) => n.tag === "" && n.html.trim() === "";
const isSectionHeading = (n: RootNode) => n.tag === "h2" && n.text === FEEDBACK_HEADING;
const refOf = (n: RootNode): string | null => (n.tag === "h3" ? REF_RE.exec(n.text)?.[1] ?? null : null);

/** [start, end) node indexes of the block headed at `i`: h3, optional average p, optional ul. */
function blockExtent(nodes: RootNode[], i: number): [number, number] {
  let end = i + 1;
  const next = (from: number) => {
    let j = from;
    while (j < nodes.length && isBlank(nodes[j])) j += 1;
    return j;
  };
  let j = next(end);
  if (j < nodes.length && nodes[j].tag === "p" && nodes[j].text.startsWith("Average score")) {
    end = j + 1;
    j = next(end);
  }
  if (j < nodes.length && nodes[j].tag === "ul") end = j + 1;
  return [i, end];
}

// --- Building --------------------------------------------------------------

/** Last 12 hex characters of a session id (ObjectId random + counter bytes). */
export function feedbackRef(sessionId: string): string | null {
  const ref = String(sessionId).slice(-12).toLowerCase();
  return /^[0-9a-f]{12}$/.test(ref) ? ref : null;
}

function clamp(text: string | undefined): string {
  return String(text ?? "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FEEDBACK_STRING)
    .trim();
}

export interface FeedbackAnswer {
  score: number;
  feedback?: string;
  tip?: string;
}

export interface FeedbackBlock {
  ref: string;
  html: string;
}

function formatDate(d: Date): string {
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}

/**
 * One block for a session and CV topic from all of that topic's answers in
 * the session. Returns null when no answer carries feedback or tip text
 * (the block would only repeat a number) or the session id has no usable ref.
 */
export function buildFeedbackBlock(input: {
  sessionId: string;
  date: Date;
  answers: FeedbackAnswer[];
}): FeedbackBlock | null {
  const ref = feedbackRef(input.sessionId);
  if (!ref || input.answers.length === 0) return null;

  const withText = input.answers
    .filter((a) => clamp(a.feedback) || clamp(a.tip))
    .sort((a, b) => a.score - b.score)
    .slice(0, MAX_ANSWERS_PER_BLOCK);
  if (withText.length === 0) return null;

  const average = input.answers.reduce((s, a) => s + a.score, 0) / input.answers.length;
  const avg = (Math.round(average * 10) / 10).toString();
  const n = input.answers.length;

  const items: string[] = [];
  for (const a of withText) {
    const feedback = clamp(a.feedback);
    const tip = clamp(a.tip);
    if (feedback) items.push(`<li><p>Feedback: ${escapeHtml(feedback)}</p></li>`);
    if (tip) items.push(`<li><p>Tip: ${escapeHtml(tip)}</p></li>`);
  }

  const html =
    `<h3>Mock interview, ${formatDate(input.date)} (ref ${ref})</h3>` +
    `<p>Average score ${avg}/10 across ${n} ${n === 1 ? "answer" : "answers"}.</p>` +
    `<ul>${items.join("")}</ul>`;
  return { ref, html };
}

// --- Editing ---------------------------------------------------------------

/** Drops the oldest blocks (first in document order) until at most `max` remain. */
export function trimFeedbackBlocks(html: string, max: number = MAX_FEEDBACK_SESSIONS): string {
  let nodes = splitRootNodes(html);
  for (;;) {
    const heads = nodes.map((n, i) => (refOf(n) ? i : -1)).filter((i) => i >= 0);
    if (heads.length <= max) return join(nodes);
    const [start, end] = blockExtent(nodes, heads[0]);
    nodes = [...nodes.slice(0, start), ...nodes.slice(end)];
  }
}

/**
 * Inserts the block, or replaces the existing block with the same ref in
 * place (never duplicates), then trims to MAX_FEEDBACK_SESSIONS. Creates the
 * `<hr><h2>Interview feedback</h2>` header when the section heading is missing.
 */
export function upsertFeedbackBlock(description: string, block: FeedbackBlock): string {
  const nodes = splitRootNodes(description);
  const existing = nodes.findIndex((n) => refOf(n) === block.ref);

  let result: string;
  if (existing >= 0) {
    const [start, end] = blockExtent(nodes, existing);
    result = join(nodes.slice(0, start)) + block.html + join(nodes.slice(end));
  } else if (nodes.some(isSectionHeading)) {
    result = description + block.html;
  } else {
    result = `${description}<hr><h2>${FEEDBACK_HEADING}</h2>${block.html}`;
  }
  return trimFeedbackBlocks(result);
}

/**
 * Removes the feedback section: from the `<hr>` directly before the heading
 * (when present) or from the heading to the end of the document. Idempotent;
 * returns the input unchanged when there is no section.
 */
export function stripInterviewFeedback(html: string): string {
  const nodes = splitRootNodes(html);
  const h = nodes.findIndex(isSectionHeading);
  if (h < 0) return html;
  let start = h;
  if (start > 0 && nodes[start - 1].tag === "hr") start -= 1;
  return join(nodes.slice(0, start));
}

/**
 * The earlier description-only cleanup rule: the description with the
 * interview-feedback section stripped hashes to `hash`. It misses text at or
 * below the heading, so the cleanup no longer uses it (see cvEdits.ts); kept as
 * the reference for the "earlier rule" in scripts/report-cv-kept-topics.js.
 */
export function isCvTopicUnedited(description: string, hash: string | undefined): boolean {
  return Boolean(hash) && sha256Hex(stripInterviewFeedback(description)) === hash;
}
