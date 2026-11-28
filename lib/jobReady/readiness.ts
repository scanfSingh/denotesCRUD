/**
 * Pure per-CV-topic aggregates for the Progress tab and the home
 * "How job-ready am I?" summary. Same recent-answers window and weak
 * threshold as the existing Progress aggregation.
 */
import {
  MAX_ANSWERS_CONSIDERED,
  aggregateProgress,
  getWeakThreshold,
  type ProgressAnswerInput,
  type TopicStat,
} from "@/lib/interview/progress";
import { groupAnswersByCvTopic } from "./cvMatch";

export interface CvTopicStat {
  cvKey: string;
  topicId: string;
  title: string;
  averageScore: number | null;
  answerCount: number;
  weakCount: number;
  weak: boolean;
}

export interface ReviseItem {
  topicId: string;
  title: string;
  averageScore: number | null;
  reason: "weak" | "not-practised";
}

export interface ReadinessView {
  enabled: boolean;
  totalCvTopics: number;
  coveredCount: number;
  weakCount: number;
  /** Mean of per-topic averages over covered topics. */
  averageScore: number | null;
  /** Every CV topic, CV order. */
  topics: CvTopicStat[];
  /** Max 3. */
  nextToRevise: ReviseItem[];
  hasInterviewData: boolean;
}

export const MAX_REVISE = 3;

export const DISABLED_READINESS: ReadinessView = {
  enabled: false,
  totalCvTopics: 0,
  coveredCount: 0,
  weakCount: 0,
  averageScore: null,
  topics: [],
  nextToRevise: [],
  hasInterviewData: false,
};

const toTime = (d: Date | string) => new Date(d).getTime();
const round1 = (n: number) => Math.round(n * 10) / 10;

export interface CvTopicInput {
  id: string;
  title: string;
  cvKey: string;
}

/** Per-CV-topic stats plus the answers that matched no CV topic. */
export function computeCvStats(
  cvTopics: CvTopicInput[],
  answers: ProgressAnswerInput[],
  threshold: number = getWeakThreshold()
): { topics: CvTopicStat[]; otherTopics: TopicStat[]; rawAverages: Map<string, number> } {
  const recent = [...answers]
    .filter((a) => Number.isFinite(a.score) && a.score >= 1 && a.score <= 10)
    .sort((a, b) => toTime(b.createdAt) - toTime(a.createdAt))
    .slice(0, MAX_ANSWERS_CONSIDERED);

  const { byCvKey, other } = groupAnswersByCvTopic(recent, cvTopics);
  const rawAverages = new Map<string, number>();

  const topics: CvTopicStat[] = cvTopics.map((t) => {
    const scores = (byCvKey.get(t.cvKey) ?? []).map((a) => a.score);
    if (scores.length === 0) {
      return {
        cvKey: t.cvKey,
        topicId: t.id,
        title: t.title,
        averageScore: null,
        answerCount: 0,
        weakCount: 0,
        weak: false,
      };
    }
    const avg = scores.reduce((x, y) => x + y, 0) / scores.length;
    rawAverages.set(t.cvKey, avg);
    return {
      cvKey: t.cvKey,
      topicId: t.id,
      title: t.title,
      averageScore: round1(avg),
      answerCount: scores.length,
      weakCount: scores.filter((s) => s < threshold).length,
      weak: avg < threshold,
    };
  });

  const otherTopics = aggregateProgress([], other, threshold).topics;
  return { topics, otherTopics, rawAverages };
}

export function buildReadiness(
  cvTopics: CvTopicInput[],
  answers: ProgressAnswerInput[],
  threshold: number = getWeakThreshold()
): ReadinessView {
  const { topics, rawAverages } = computeCvStats(cvTopics, answers, threshold);
  const covered = topics.filter((t) => t.answerCount > 0);
  const averageScore =
    covered.length > 0
      ? round1(covered.reduce((sum, t) => sum + (rawAverages.get(t.cvKey) ?? 0), 0) / covered.length)
      : null;

  const weak = topics
    .filter((t) => t.weak)
    .sort(
      (a, b) =>
        (a.averageScore ?? 0) - (b.averageScore ?? 0) ||
        b.weakCount - a.weakCount ||
        a.title.localeCompare(b.title)
    )
    .map<ReviseItem>((t) => ({ topicId: t.topicId, title: t.title, averageScore: t.averageScore, reason: "weak" }));
  const notPractised = topics
    .filter((t) => t.answerCount === 0)
    .map<ReviseItem>((t) => ({ topicId: t.topicId, title: t.title, averageScore: null, reason: "not-practised" }));

  return {
    enabled: true,
    totalCvTopics: topics.length,
    coveredCount: covered.length,
    weakCount: topics.filter((t) => t.weak).length,
    averageScore,
    topics,
    nextToRevise: [...weak, ...notPractised].slice(0, MAX_REVISE),
    hasInterviewData: covered.length > 0,
  };
}
