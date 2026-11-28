/**
 * Pure helpers for the Learning Plan tab: normalizing legacy plan items,
 * carrying "done" state across regeneration, staleness, and building the
 * weak-topic input for the generator. No I/O here - see
 * app/interview-learning-plan-actions.ts.
 */
import type { LearningTopic } from "./insightsStore";
import {
  normalizeTopicKey,
  type ProgressAnswerInput,
  type TopicStat,
} from "./progress";

export const MAX_SAMPLE_ANSWERS = 3;
const MAX_SNIPPET_LENGTH = 300;

export interface PlanItem extends LearningTopic {
  topicKey: string;
  steps: string[];
  done: boolean;
}

/** Fills topicKey, steps and done on items saved before this feature. */
export function normalizeLegacyItems(topics: LearningTopic[] | undefined | null): PlanItem[] {
  return (topics ?? []).map((t) => ({
    ...t,
    topicKey: t.topicKey || normalizeTopicKey(t.topic),
    steps: Array.isArray(t.steps) ? t.steps : [],
    done: t.done === true,
  }));
}

/** Copies `done` from the previous plan onto new items with the same topicKey. */
export function mergeDoneState(
  previous: LearningTopic[] | undefined | null,
  next: LearningTopic[]
): LearningTopic[] {
  const doneKeys = new Set(
    (previous ?? [])
      .filter((t) => t.done === true)
      .map((t) => t.topicKey || normalizeTopicKey(t.topic))
  );
  return next.map((t) => {
    const key = t.topicKey || normalizeTopicKey(t.topic);
    return { ...t, topicKey: key, done: doneKeys.has(key) };
  });
}

/** True when more interviews were completed than the plan was based on. */
export function isPlanStale(completedSessionCount: number, basedOnSessionCount: number): boolean {
  return completedSessionCount > basedOnSessionCount;
}

export interface WeakTopicInput {
  topic: string;
  averageScore: number;
  answerCount: number;
  samples: { question: string; answer: string; score: number }[];
}

const clip = (s: string) => (s.length > MAX_SNIPPET_LENGTH ? `${s.slice(0, MAX_SNIPPET_LENGTH)}...` : s);

/**
 * Weak topics (those in `suggestions`) enriched with their stats and up to
 * 3 lowest-scoring answers each.
 */
export function buildWeakTopicInput(
  suggestions: { topic: string }[],
  topicStats: TopicStat[],
  answers: (ProgressAnswerInput & { question: string; answer: string })[]
): WeakTopicInput[] {
  const out: WeakTopicInput[] = [];
  for (const s of suggestions) {
    const key = normalizeTopicKey(s.topic);
    const stat = topicStats.find((t) => normalizeTopicKey(t.topic) === key);
    if (!stat) continue;
    const samples = answers
      .filter((a) => (a.topicKey || normalizeTopicKey(a.topic)) === key)
      .sort((a, b) => a.score - b.score)
      .slice(0, MAX_SAMPLE_ANSWERS)
      .map((a) => ({ question: clip(a.question), answer: clip(a.answer), score: a.score }));
    out.push({
      topic: stat.topic,
      averageScore: stat.averageScore,
      answerCount: stat.answerCount,
      samples,
    });
  }
  return out;
}
