/**
 * Pure helpers for interview progress tracking: sanitizing the model's
 * per-answer scores, aggregating them into a trend / per-topic stats /
 * revision suggestions, and linking suggestions to the user's own
 * topics. No I/O here - see answerScoreStore.ts and
 * app/interview-progress-actions.ts for the data access.
 */
import type { CvTopicStat } from "@/lib/jobReady/readiness";
import { interviewConfig } from "./config";

export const MAX_SUGGESTIONS = 8;
export const MAX_ANSWERS_CONSIDERED = 200;
export const MAX_TOPIC_LENGTH = 80;
export const MAX_FEEDBACK_LENGTH = 200;

/** Weak-score threshold from config (INTERVIEW_WEAK_SCORE_THRESHOLD, default 6). */
export function getWeakThreshold(): number {
  const t = interviewConfig.weakScoreThreshold;
  return Number.isFinite(t) && t > 0 ? t : 6;
}

/** Case-insensitive grouping key: trimmed, whitespace collapsed, lowercased. */
export function normalizeTopicKey(topic: string): string {
  return String(topic ?? "").trim().replace(/\s+/g, " ").toLowerCase();
}

function cleanTopicLabel(topic: unknown): string {
  const label = String(topic ?? "").trim().replace(/\s+/g, " ").slice(0, MAX_TOPIC_LENGTH).trim();
  return label || "General";
}

/** Plain text only: tags and control characters removed, clamped. Undefined when empty. */
function cleanFeedbackText(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const text = value
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/<[^>]*>/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FEEDBACK_LENGTH)
    .trim();
  return text || undefined;
}

export interface SanitizedAnswerScore {
  turnIndex: number; // 0-based
  question: string;
  answer: string;
  topic: string;
  topicKey: string;
  score: number; // integer 1-10
  feedback?: string; // plain text, optional (lowest-scoring answers only)
  tip?: string;
}

/**
 * Turns the model's raw `answerScores` (1-based `turn`) into clean
 * entries. Never throws: non-arrays give [], bad entries are dropped or
 * repaired (score clamped to 1-10, topic defaulting to "General").
 */
export function sanitizeAnswerScores(
  raw: unknown,
  turns: { question: string; answer?: string }[]
): SanitizedAnswerScore[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<number>();
  const out: SanitizedAnswerScore[] = [];

  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const e = entry as Record<string, unknown>;
    const turn = Number(e.turn);
    if (!Number.isInteger(turn)) continue;
    const turnIndex = turn - 1;
    const t = turns[turnIndex];
    if (!t || !t.answer || seen.has(turnIndex)) continue;

    const rawScore = Number(e.score);
    if (e.score === null || e.score === undefined || e.score === "" || !Number.isFinite(rawScore)) continue;
    const score = Math.min(10, Math.max(1, Math.round(rawScore)));

    const topic = cleanTopicLabel(e.topic);
    seen.add(turnIndex);
    const feedback = cleanFeedbackText(e.feedback);
    const tip = cleanFeedbackText(e.tip);
    out.push({
      turnIndex,
      question: t.question,
      answer: t.answer,
      topic,
      topicKey: normalizeTopicKey(topic),
      score,
      ...(feedback ? { feedback } : {}),
      ...(tip ? { tip } : {}),
    });
  }
  return out;
}

export interface ProgressSessionInput {
  id: string;
  role: string;
  difficulty: string;
  score: number;
  completedAt: Date | string;
  /** Missing reads as "real". */
  mode?: "practice" | "real";
  excludedFromVerdict?: boolean;
}

export interface ProgressAnswerInput {
  topic: string;
  topicKey: string;
  score: number;
  createdAt: Date | string;
}

export interface TrendPoint {
  sessionId: string;
  role: string;
  difficulty: string;
  score: number;
  completedAt: string;
  /** Missing reads as "real". Practice points never count towards the verdict. */
  mode?: "practice" | "real";
  /** Only ever true: the point stays in the trend but not in the verdict. */
  excludedFromVerdict?: true;
}

export interface TopicStat {
  topic: string;
  averageScore: number;
  answerCount: number;
  weakCount: number;
}

export interface Suggestion {
  topic: string;
  averageScore: number;
  weakCount: number;
  matchedTopic?: { id: string; title: string };
}

export interface ProgressView {
  trend: TrendPoint[];
  topics: TopicStat[];
  suggestions: Suggestion[];
  hasAnswerData: boolean;
  /** Present when jobReady.interviewFeedback is on: every CV topic, CV order. */
  cvTopics?: CvTopicStat[];
  /** Present with cvTopics: topics that did not map to a CV topic. */
  otherTopics?: TopicStat[];
}

export const EMPTY_PROGRESS: ProgressView = {
  trend: [],
  topics: [],
  suggestions: [],
  hasAnswerData: false,
};

const toTime = (d: Date | string) => new Date(d).getTime();
const round1 = (n: number) => Math.round(n * 10) / 10;

export function aggregateProgress(
  sessions: ProgressSessionInput[],
  answerScores: ProgressAnswerInput[],
  threshold: number = getWeakThreshold()
): ProgressView {
  const trend: TrendPoint[] = sessions
    .filter((s) => Number.isFinite(s.score) && s.score >= 1 && s.score <= 10)
    .sort((a, b) => toTime(a.completedAt) - toTime(b.completedAt))
    .map((s) => ({
      sessionId: s.id,
      role: s.role,
      difficulty: s.difficulty,
      score: s.score,
      completedAt: new Date(s.completedAt).toISOString(),
      ...(s.mode ? { mode: s.mode } : {}),
      ...(s.excludedFromVerdict ? { excludedFromVerdict: true as const } : {}),
    }));

  // Most recent answers first, capped, so old history can't swamp new progress.
  const recent = [...answerScores]
    .filter((a) => Number.isFinite(a.score) && a.score >= 1 && a.score <= 10)
    .sort((a, b) => toTime(b.createdAt) - toTime(a.createdAt))
    .slice(0, MAX_ANSWERS_CONSIDERED);

  const groups = new Map<string, { topic: string; scores: number[] }>();
  for (const a of recent) {
    const key = a.topicKey || normalizeTopicKey(a.topic);
    const g = groups.get(key);
    if (g) g.scores.push(a.score);
    else groups.set(key, { topic: a.topic, scores: [a.score] }); // first seen = most recent casing
  }

  const topics: TopicStat[] = Array.from(groups.values()).map((g) => ({
    topic: g.topic,
    averageScore: round1(g.scores.reduce((x, y) => x + y, 0) / g.scores.length),
    answerCount: g.scores.length,
    weakCount: g.scores.filter((s) => s < threshold).length,
  }));
  const rank = (a: TopicStat, b: TopicStat) =>
    a.averageScore - b.averageScore || b.weakCount - a.weakCount || a.topic.localeCompare(b.topic);
  topics.sort(rank);

  const suggestions: Suggestion[] = topics
    .filter((t) => t.averageScore < threshold && t.weakCount >= 1)
    .slice(0, MAX_SUGGESTIONS)
    .map((t) => ({ topic: t.topic, averageScore: t.averageScore, weakCount: t.weakCount }));

  return { trend, topics, suggestions, hasAnswerData: answerScores.length > 0 };
}

export function containsWholePhrase(haystack: string, needle: string): boolean {
  if (!needle) return false;
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(^|[^a-z0-9])${escaped}($|[^a-z0-9])`).test(haystack);
}

/**
 * Attaches the user's own topic (by title) to each suggestion. Exact
 * (case-insensitive) title match wins over a whole-word partial match;
 * the first such topic is used. Unmatched suggestions are returned as-is.
 */
export function matchUserTopics(
  suggestions: Suggestion[],
  userTopics: { id: string; title: string }[]
): Suggestion[] {
  const normalized = userTopics.map((t) => ({ ...t, key: normalizeTopicKey(t.title) }));
  return suggestions.map((s) => {
    const key = normalizeTopicKey(s.topic);
    if (!key) return s;
    const exact = normalized.find((t) => t.key === key);
    const match =
      exact ??
      normalized.find(
        (t) => t.key && (containsWholePhrase(key, t.key) || containsWholePhrase(t.key, key))
      );
    return match ? { ...s, matchedTopic: { id: match.id, title: match.title } } : s;
  });
}
