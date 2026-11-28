/**
 * Pure mapping of an interview answer label to one of the user's CV topics.
 * Nothing authoritative is stored: the mapping is recomputed at read time
 * against the current CV topics.
 */
import { containsWholePhrase, normalizeTopicKey } from "@/lib/interview/progress";

export interface CvTopicRef {
  id: string;
  title: string;
  cvKey: string;
}

/**
 * The CV topic whose `cvKey` equals the label key, else the first one whose
 * key is a whole phrase inside the label or vice versa. Null when none.
 */
export function matchCvTopics<T extends { cvKey: string }>(
  topicKey: string,
  cvTopics: T[]
): T | null {
  const key = normalizeTopicKey(topicKey);
  if (!key) return null;
  const exact = cvTopics.find((t) => t.cvKey === key);
  if (exact) return exact;
  return (
    cvTopics.find(
      (t) => t.cvKey && (containsWholePhrase(key, t.cvKey) || containsWholePhrase(t.cvKey, key))
    ) ?? null
  );
}

export interface GroupedAnswers<A> {
  /** Answers per matched CV topic, keyed by cvKey (insertion order = input order). */
  byCvKey: Map<string, A[]>;
  /** Answers that matched no CV topic. */
  other: A[];
}

export function groupAnswersByCvTopic<A extends { topic: string; topicKey?: string }, T extends { cvKey: string }>(
  answers: A[],
  cvTopics: T[]
): GroupedAnswers<A> {
  const byCvKey = new Map<string, A[]>();
  const other: A[] = [];
  for (const a of answers) {
    const match = matchCvTopics(a.topicKey || normalizeTopicKey(a.topic), cvTopics);
    if (!match) {
      other.push(a);
      continue;
    }
    const list = byCvKey.get(match.cvKey);
    if (list) list.push(a);
    else byCvKey.set(match.cvKey, [a]);
  }
  return { byCvKey, other };
}
