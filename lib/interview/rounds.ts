/**
 * Pure helpers for interview rounds and practice mode: the round/mode
 * enums with their metadata and prompt fragments, adaptive difficulty,
 * and tolerant normalisation of stored settings and per-answer feedback.
 * No I/O here.
 */

export type InterviewRound = "technical" | "behavioral" | "system-design" | "hr";
export type InterviewMode = "practice" | "real";
export type InterviewLevel = "easy" | "medium" | "hard";

export const DEFAULT_ROUND: InterviewRound = "technical";
export const DEFAULT_MODE: InterviewMode = "real";
/** Mode pre-selected in the setup UI (stored sessions without a mode read as "real"). */
export const DEFAULT_SETUP_MODE: InterviewMode = "practice";

export interface RoundInfo {
  label: string;
  /** Label used in the start button, e.g. "Start technical practice". */
  buttonLabel: string;
  description: string;
  /** Question style fragment for the system prompt. */
  style: string;
  /** Scoring rubric fragment for the system prompt. */
  rubric: string;
}

export const ROUND_IDS: InterviewRound[] = ["technical", "behavioral", "system-design", "hr"];
export const MODE_IDS: InterviewMode[] = ["practice", "real"];
const LEVELS: InterviewLevel[] = ["easy", "medium", "hard"];

export const ROUNDS: Record<InterviewRound, RoundInfo> = {
  technical: {
    label: "Technical",
    buttonLabel: "technical",
    description: "Coding, concepts and problem solving grounded in your skills.",
    style:
      "Ask technical questions about the candidate's skills and projects: concepts, debugging, trade-offs in code and how they would solve concrete problems.",
    rubric:
      "Score on correctness, depth and clarity: is the answer technically right, does it go beyond surface level, and is it explained clearly.",
  },
  behavioral: {
    label: "Behavioral",
    buttonLabel: "behavioral",
    description: "Past experience told as stories: teamwork, conflict, ownership.",
    style:
      "Ask behavioral questions about past experience (teamwork, conflict, failure, ownership, leadership) and follow up on the specifics of the stories told.",
    rubric:
      "Score using the STAR structure: Situation, Task, Action and Result. Reward concrete actions and measurable results; penalise vague or purely hypothetical answers.",
  },
  "system-design": {
    label: "System design",
    buttonLabel: "system design",
    description: "Design a system end to end: requirements, trade-offs, scale.",
    style:
      "Ask system design questions: have the candidate design a service or feature, clarify requirements, choose components and data models, and discuss bottlenecks.",
    rubric:
      "Score on requirements gathering, trade-offs between options, and how the design handles scale and failure.",
  },
  hr: {
    label: "HR round",
    buttonLabel: "HR round",
    description: "Motivation, expectations and fit: how you communicate.",
    style:
      "Ask HR-style questions: motivation, career goals, strengths and weaknesses, salary and availability expectations, and culture fit.",
    rubric:
      "Score on clarity, confidence and honesty: a concise, well-structured and self-assured answer that fits the role.",
  },
};

export const MODES: Record<InterviewMode, { label: string; description: string; buttonLabel: string }> = {
  practice: {
    label: "Practice mode",
    description: "Feedback after every answer, with the option to retry. Does not count towards Job ready.",
    buttonLabel: "practice",
  },
  real: {
    label: "Real interview",
    description: "No feedback until the end, like the real thing. Can count towards Job ready.",
    buttonLabel: "interview",
  },
};

/** Unknown/missing values fall back to the default; never trust the client. */
export function parseRound(value: unknown): InterviewRound {
  return typeof value === "string" && (ROUND_IDS as string[]).includes(value)
    ? (value as InterviewRound)
    : DEFAULT_ROUND;
}

export function parseMode(value: unknown): InterviewMode {
  return value === "practice" || value === "real" ? value : DEFAULT_MODE;
}

export function parseLevel(value: unknown): InterviewLevel | undefined {
  return typeof value === "string" && (LEVELS as string[]).includes(value)
    ? (value as InterviewLevel)
    : undefined;
}

/** Parses an "adaptive" form value ("true"/"false"/boolean); anything else is false. */
export function parseAdaptive(value: unknown): boolean {
  return value === true || value === "true";
}

/** Harder at score >= 8, easier at <= 5, otherwise the same; clamped to easy..hard. */
export function nextLevel(current: InterviewLevel, score: number): InterviewLevel {
  const i = LEVELS.indexOf(current);
  if (i < 0 || !Number.isFinite(score)) return current;
  if (score >= 8) return LEVELS[Math.min(LEVELS.length - 1, i + 1)];
  if (score <= 5) return LEVELS[Math.max(0, i - 1)];
  return current;
}

export type LevelTrend = "harder" | "easier" | "same";

/** What the next question's level does relative to the current one, for the UI chip. */
export function levelTrend(current: InterviewLevel, score: number): LevelTrend {
  const next = nextLevel(current, score);
  const d = LEVELS.indexOf(next) - LEVELS.indexOf(current);
  return d > 0 ? "harder" : d < 0 ? "easier" : "same";
}

export interface SessionSettings {
  round: InterviewRound;
  mode: InterviewMode;
  adaptive: boolean;
}

/** Defaults old sessions (no round/mode/adaptive) to technical / real / non-adaptive. */
export function normalizeSessionSettings(
  doc: { round?: unknown; mode?: unknown; adaptive?: unknown } | null | undefined
): SessionSettings {
  return {
    round: parseRound(doc?.round),
    mode: parseMode(doc?.mode),
    adaptive: doc?.adaptive === true,
  };
}

/** "Start technical practice · 30 min" / "Start system design interview · 60 min". */
export function buildStartLabel(round: InterviewRound, mode: InterviewMode, durationMinutes: number): string {
  return `Start ${ROUNDS[parseRound(round)].buttonLabel} ${MODES[parseMode(mode)].buttonLabel} · ${durationMinutes} min`;
}

/** "Technical · Practice" style label for history. */
export function formatRoundModeLabel(round: InterviewRound, mode: InterviewMode): string {
  return `${ROUNDS[round].label} · ${mode === "practice" ? "Practice" : "Real"}`;
}

export interface AnswerFeedback {
  score: number; // integer 1-10
  right: string[];
  missing: string[];
  strong: string[];
}

export const MAX_FEEDBACK_ITEMS = 4;
export const MAX_FEEDBACK_ITEM_LENGTH = 200;

function cleanItems(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const v of value) {
    if (typeof v !== "string") continue;
    const text = v
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f]+/g, " ")
      .replace(/<[^>]*>/g, "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, MAX_FEEDBACK_ITEM_LENGTH)
      .trim();
    if (text) out.push(text);
    if (out.length >= MAX_FEEDBACK_ITEMS) break;
  }
  return out;
}

/**
 * Validates raw model feedback. Returns null for anything malformed:
 * non-object, missing/out-of-range score, or no usable list items at all.
 */
export function sanitizeAnswerFeedback(raw: unknown): AnswerFeedback | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const r = raw as Record<string, unknown>;
  if (r.score === null || r.score === undefined || r.score === "") return null;
  const n = Number(r.score);
  if (!Number.isFinite(n) || n < 1 || n > 10) return null;
  const right = cleanItems(r.right);
  const missing = cleanItems(r.missing);
  const strong = cleanItems(r.strong);
  if (right.length + missing.length + strong.length === 0) return null;
  return { score: Math.round(n), right, missing, strong };
}
