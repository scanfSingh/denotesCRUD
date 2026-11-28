import type { ProgressView, Suggestion, TopicStat } from "./progress";

/** Minimal shape of `getMyLearningPlan()` this helper needs. */
export interface HomePlanInput {
  plan: { topics: { done: boolean }[] } | null;
  completedSessionCount: number;
  stale: boolean;
}

export interface HomeSummary {
  sessionsCompleted: number;
  latestScore: number | null;
  averageScore: number | null;
  trendScores: number[];
  weakestTopics: TopicStat[];
  suggestions: Suggestion[];
  plan: { done: number; total: number; stale: boolean } | null;
  isEmpty: boolean;
}

const MAX_ITEMS = 3;

/** Pure derivation of the home-page widget numbers; either input may be null. */
export function buildHomeSummary(
  progress: ProgressView | null,
  planResult: HomePlanInput | null
): HomeSummary {
  const trendScores = (progress?.trend ?? []).map((p) => p.score);
  const sessionsCompleted = Math.max(trendScores.length, planResult?.completedSessionCount ?? 0);
  const latestScore = trendScores.length ? trendScores[trendScores.length - 1] : null;
  const averageScore = trendScores.length
    ? Math.round((trendScores.reduce((a, b) => a + b, 0) / trendScores.length) * 10) / 10
    : null;
  const weakestTopics = [...(progress?.topics ?? [])]
    .sort((a, b) => a.averageScore - b.averageScore)
    .slice(0, MAX_ITEMS);
  const suggestions = (progress?.suggestions ?? []).slice(0, MAX_ITEMS);
  const items = planResult?.plan?.topics ?? null;
  const plan = items
    ? { done: items.filter((i) => i.done).length, total: items.length, stale: planResult?.stale ?? false }
    : null;
  return {
    sessionsCompleted,
    latestScore,
    averageScore,
    trendScores,
    weakestTopics,
    suggestions,
    plan,
    isEmpty: sessionsCompleted === 0 && !progress?.hasAnswerData,
  };
}
