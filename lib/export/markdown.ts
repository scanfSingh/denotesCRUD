/**
 * Markdown renderers for exports. Every user or model string goes through
 * `escapeMarkdown` (or a code span/fence, where nothing renders), so opening a
 * file runs no script and loads no remote resource.
 */
import * as cheerio from "cheerio";
import { sanitizeHtml, sanitizeUrl } from "@/lib/security/sanitizeHtml";

// C0/C1 controls except tab and newline.
const CONTROLS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F]/g;
const DATA_IMAGE_RE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/]+={0,2}$/;

function escapeLine(line: string): string {
  return (
    line
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/[\\`*_[\]>#|~!]/g, "\\$&")
      // Line-start list, heading underline and thematic break markers.
      .replace(/^(\s*)([-+=])/, "$1\\$2")
      .replace(/^(\s*\d+)([.)])/, "$1\\$2")
  );
}

/** Plain text to Markdown, keeping line breaks as hard breaks. */
export function escapeMarkdown(value: unknown): string {
  if (typeof value !== "string") return "";
  const lines = value
    .replace(/\r\n?|[\u2028\u2029]/g, "\n")
    .replace(CONTROLS, "")
    .split("\n")
    // Four columns of leading whitespace (spaces or a tab) would start a code block.
    .map((l) => escapeLine(l).replace(/^(?= {4}| {0,3}\t)[ \t]+/, (ws) => "&nbsp;".repeat(ws.length)));
  return lines.map((l, i) => (l.trim() && lines[i + 1]?.trim() ? `${l}\\` : l)).join("\n");
}

/** Escaped text on a single line, for headings, list labels and link text. */
export function escapeInline(value: unknown): string {
  return typeof value === "string" ? escapeMarkdown(value.replace(/\s+/g, " ").trim()) : "";
}

export function isoDate(value: unknown): string | undefined {
  if (!value) return undefined;
  const d = new Date(value as string);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

/**
 * JSON string literals are valid YAML. Viewers without front matter support parse the block as
 * Markdown, so `<`, `!`, `[` and `]` are escaped too, as are the YAML line separators.
 */
export function frontMatter(fields: Record<string, string | undefined>): string {
  const lines = Object.entries(fields)
    .filter((e): e is [string, string] => typeof e[1] === "string" && e[1] !== "")
    .map(
      ([k, v]) =>
        `${k}: ${JSON.stringify(v).replace(/[<!\[\]\u007F-\u009F\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, "0")}`)}`
    );
  return `---\n${lines.join("\n")}\n---`;
}

/** Link destination that is safe to emit, or null. http(s), relative and mailto only. */
export function safeLink(url: unknown): string | null {
  if (typeof url !== "string") return null;
  const mail = url.trim();
  const safe = /^mailto:[^\u0000- ]+$/i.test(mail) ? mail : sanitizeUrl(url);
  if (!safe) return null;
  return (
    safe
      .replace(/[\u0000- "()<>[\\\]`{|}\u007F-\u009F]/g, (c) => encodeURIComponent(c).replace(/\(/g, "%28").replace(/\)/g, "%29"))
      // Markdown decodes entities in destinations ("javascript&colon;..."), so neutralise them.
      .replace(/&/g, "&amp;")
  );
}

const longestRun = (text: string) => Math.max(0, ...(text.match(/`+/g) ?? []).map((r) => r.length));

interface Node {
  type: string;
  data?: string;
  name?: string;
  attribs?: Record<string, string>;
  children?: Node[];
}

const BLOCK_TAGS = new Set(["p", "div", "h1", "h2", "h3", "ul", "ol", "pre", "blockquote", "hr"]);

function textContent(node: Node): string {
  if (node.type === "text") return node.data ?? "";
  if (node.name === "br") return "\n";
  return (node.children ?? []).map(textContent).join("");
}

function wrap(marker: string, inner: string): string {
  const [, lead, core, tail] = /^(\s*)([\s\S]*?)((?:\s|\\\n)*)$/.exec(inner) as RegExpExecArray;
  return core ? `${lead}${marker}${core}${marker}${tail}` : inner;
}

function codeSpan(raw: string): string {
  const text = raw.replace(CONTROLS, "").replace(/[\r\n\u2028\u2029]+/g, " ");
  if (!text) return "";
  const fence = "`".repeat(longestRun(text) + 1);
  const pad = text.startsWith("`") || text.endsWith("`") ? " " : "";
  return `${fence}${pad}${text}${pad}${fence}`;
}

function image(attribs: Record<string, string>, inLink: boolean): string {
  const src = attribs.src ?? "";
  const alt = escapeInline(attribs.alt);
  if (DATA_IMAGE_RE.test(src)) return `![${alt}](${src})`;
  // A remote image would load on open: emit a plain link instead (links can't nest).
  const url = safeLink(src);
  if (!url || inLink) return alt;
  return `[${alt ? `Image: ${alt}` : "Image"}](${url})`;
}

function inline(nodes: Node[], inLink = false): string {
  let out = "";
  for (const node of nodes) {
    if (node.type === "text") {
      out += escapeMarkdown((node.data ?? "").replace(/[ \t\r\n\f]+/g, " "));
      continue;
    }
    if (node.type !== "tag") continue;
    const children = node.children ?? [];
    switch (node.name) {
      case "br":
        out += "\\\n";
        break;
      case "strong":
      case "b":
        out += wrap("**", inline(children, inLink));
        break;
      case "em":
      case "i":
        out += wrap("*", inline(children, inLink));
        break;
      case "s":
      case "strike":
      case "del":
        out += wrap("~~", inline(children, inLink));
        break;
      case "code": {
        const span = codeSpan(textContent(node));
        // Touching backtick runs would merge and unbalance the span.
        out += span.startsWith("`") && out.endsWith("`") ? ` ${span}` : span;
        break;
      }
      case "a": {
        const label = inline(children, true);
        const url = safeLink(node.attribs?.href);
        out += url && label.trim() ? `[${label}](${url})` : label;
        break;
      }
      case "img":
        out += image(node.attribs ?? {}, inLink);
        break;
      default:
        out += inline(children, inLink);
    }
  }
  return out;
}

const tidy = (text: string) =>
  text
    .replace(/^[ \t]+|[ \t]+$/gm, "")
    .replace(/^(?:\\\n)+|(?:\\\n)+$/g, "")
    .trim();

const indent = (text: string, first: string, rest: string) =>
  text
    .split("\n")
    .map((l, i) => (i === 0 ? first + l : l ? rest + l : l))
    .join("\n");

function fenced(node: Node): string {
  const code = (node.children ?? []).find((c) => c.name === "code");
  const lang = /(?:^|\s)language-([\w-]+)/.exec(code?.attribs?.class ?? "")?.[1] ?? "";
  const text = textContent(node).replace(CONTROLS, "").replace(/\r\n?/g, "\n").replace(/\n$/, "");
  const fence = "`".repeat(Math.max(3, longestRun(text) + 1));
  return `${fence}${lang}\n${text}\n${fence}`;
}

function list(node: Node): string {
  const items = (node.children ?? []).filter((c) => c.name === "li");
  return items
    .map((li, i) => {
      const marker = node.name === "ol" ? `${i + 1}. ` : "- ";
      const parts = blocks(li.children ?? []);
      const body = parts.reduce((acc, p, n) => (n === 0 ? p.text : `${acc}${p.list ? "\n" : "\n\n"}${p.text}`), "");
      return indent(body, marker, " ".repeat(marker.length));
    })
    .join("\n");
}

function blocks(nodes: Node[]): { text: string; list?: boolean }[] {
  const out: { text: string; list?: boolean }[] = [];
  let run: Node[] = [];
  const push = (text: string, isList = false) => {
    if (text) out.push({ text, list: isList });
  };
  const flush = () => {
    push(tidy(inline(run)));
    run = [];
  };
  for (const node of nodes) {
    if (node.type !== "tag" || !BLOCK_TAGS.has(node.name ?? "")) {
      run.push(node);
      continue;
    }
    flush();
    const children = node.children ?? [];
    switch (node.name) {
      case "p":
      case "div":
        blocks(children).forEach((b) => out.push(b));
        break;
      case "h1":
      case "h2":
      case "h3": {
        const title = tidy(inline(children)).replace(/\\?\n/g, " ");
        if (title) push(`${"#".repeat(Number(node.name[1]))} ${title}`);
        break;
      }
      case "ul":
      case "ol":
        push(list(node), true);
        break;
      case "pre":
        push(fenced(node));
        break;
      case "blockquote": {
        const inner = blocks(children).map((b) => b.text).join("\n\n");
        if (inner) push(inner.split("\n").map((l) => (l ? `> ${l}` : ">")).join("\n"));
        break;
      }
      case "hr":
        push("---");
        break;
    }
  }
  flush();
  return out;
}

/** Topic HTML to Markdown: sanitised first, then only known tags produce markup. */
export function htmlToMarkdown(html: unknown): string {
  const clean = sanitizeHtml(html);
  if (!clean) return "";
  const $ = cheerio.load(clean, null, false);
  return blocks($.root().contents().toArray() as unknown as Node[])
    .map((b) => b.text)
    .join("\n\n");
}

const section = (title: string, body: string) => (body.trim() ? `## ${title}\n\n${body}` : "");
const bullets = (items: unknown) =>
  (Array.isArray(items) ? items : [])
    .map((s) => escapeInline(s))
    .filter(Boolean)
    .map((s) => `- ${s}`)
    .join("\n");
const document = (parts: string[]) => `${parts.filter(Boolean).join("\n\n")}\n`;

export interface ExportMeta {
  subject?: string;
  /** Topic titles from the root down. */
  topicPath?: string[];
}

export interface NoteExport {
  id: string;
  title: string;
  content?: string;
  summary?: string;
  transcription?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface TopicExport {
  id: string;
  title: string;
  description?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

function itemFrontMatter(type: "note" | "topic", item: NoteExport | TopicExport, meta: ExportMeta): string {
  return frontMatter({
    title: item.title,
    type,
    subject: meta.subject,
    topic: meta.topicPath?.join(" / "),
    created: isoDate(item.createdAt),
    updated: isoDate(item.updatedAt),
    id: item.id,
  });
}

export function renderNote(note: NoteExport, meta: ExportMeta = {}): string {
  return document([
    itemFrontMatter("note", note, meta),
    `# ${escapeInline(note.title) || "Untitled"}`,
    section("Summary", escapeMarkdown(note.summary)),
    section("Content", escapeMarkdown(note.content)),
    section("Transcription", escapeMarkdown(note.transcription)),
  ]);
}

export function renderTopic(topic: TopicExport, meta: ExportMeta = {}): string {
  return document([
    itemFrontMatter("topic", topic, meta),
    `# ${escapeInline(topic.title) || "Untitled"}`,
    htmlToMarkdown(topic.description),
  ]);
}

export interface InterviewExport {
  id: string;
  role: string;
  difficulty: string;
  durationMinutes: number;
  createdAt?: unknown;
  completedAt?: unknown;
  skills: string[];
  status: string;
  feedback?: { summary: string; strengths: string[]; improvements: string[]; score: number };
  turns: { question: string; answer?: string; bestScore?: number }[];
}

export function renderInterview(s: InterviewExport): string {
  const details = [
    `- Date: ${isoDate(s.createdAt)?.slice(0, 10) ?? "unknown"}`,
    `- Difficulty: ${escapeInline(s.difficulty)}`,
    `- Duration: ${Number(s.durationMinutes) || 0} minutes`,
    s.skills.length ? `- Skills: ${s.skills.map(escapeInline).join(", ")}` : "",
    s.feedback ? `- Score: ${Number(s.feedback.score)}/10` : `- Status: ${escapeInline(s.status)}`,
  ];
  const transcript = s.turns
    .map((t, i) => {
      const lines = [`### Question ${i + 1}`, escapeMarkdown(t.question)];
      if (t.answer) lines.push("**Answer**", escapeMarkdown(t.answer));
      if (typeof t.bestScore === "number") lines.push(`Best: ${t.bestScore}/10`);
      return lines.join("\n\n");
    })
    .join("\n\n");
  return document([
    frontMatter({
      title: s.role,
      type: "interview",
      created: isoDate(s.createdAt),
      updated: isoDate(s.completedAt),
      id: s.id,
    }),
    `# Interview report: ${escapeInline(s.role)}`,
    details.filter(Boolean).join("\n"),
    section("Summary", escapeMarkdown(s.feedback?.summary)),
    section("Strengths", bullets(s.feedback?.strengths)),
    section("To improve", bullets(s.feedback?.improvements)),
    section("Transcript", transcript),
  ]);
}

export interface LearningPlanExport {
  overallSummary: string;
  generatedAt?: unknown;
  topics: { topic: string; reason: string; priority: string; steps: string[]; done: boolean }[];
}

export function renderLearningPlan(plan: LearningPlanExport): string {
  const topics = plan.topics.map((t) =>
    [
      `## ${escapeInline(t.topic)}`,
      `Priority: ${escapeInline(t.priority)}${t.done ? " (done)" : ""}`,
      escapeMarkdown(t.reason),
      bullets(t.steps),
    ]
      .filter(Boolean)
      .join("\n\n")
  );
  return document([
    frontMatter({ title: "Learning plan", type: "learning-plan", updated: isoDate(plan.generatedAt) }),
    "# Learning plan",
    escapeMarkdown(plan.overallSummary),
    ...topics,
  ]);
}

export interface ReportCardExport {
  displayName: string;
  role: string;
  difficulty: string;
  displayAverage: string;
  verifiedAt?: unknown;
  interviewsCount: number;
  questionsCount: number;
  openToWork: boolean;
  openToWorkNote?: string;
  linkedinUrl?: string;
  skills: { topic: string; level: string; score: number }[];
  scores: { score: number; completedAt: string }[];
}

export function renderReportCard(card: ReportCardExport): string {
  const linkedin = safeLink(card.linkedinUrl);
  return document([
    frontMatter({ title: "Report card", type: "report-card", updated: isoDate(card.verifiedAt) }),
    `# Report card: ${escapeInline(card.displayName)}`,
    [
      `- Role: ${escapeInline(card.role)}`,
      `- Difficulty: ${escapeInline(card.difficulty)}`,
      `- Interview score: ${escapeInline(card.displayAverage)}/10`,
      `- Interviews completed: ${Number(card.interviewsCount) || 0}`,
      `- Questions answered: ${Number(card.questionsCount) || 0}`,
      card.openToWork ? `- Open to work${card.openToWorkNote ? `: ${escapeInline(card.openToWorkNote)}` : ""}` : "",
      linkedin ? `- [LinkedIn](${linkedin})` : "",
    ]
      .filter(Boolean)
      .join("\n"),
    section("Skills", card.skills.map((s) => `- ${escapeInline(s.topic)}: ${escapeInline(s.level)}`).join("\n")),
    section(
      "Scores",
      card.scores.map((s) => `- ${isoDate(s.completedAt)?.slice(0, 10) ?? "unknown"}: ${Number(s.score)}/10`).join("\n")
    ),
  ]);
}
