import type { Topic, Subject } from "@/app/actions";

export interface TopicStats {
  subjects: number;
  topics: number;
  root: number;
  linked: number;
}

/** Header chip numbers. A topic whose parent no longer exists counts as a root. */
export function computeTopicStats(topics: Topic[], subjects: Subject[]): TopicStats {
  const ids = new Set(topics.map((t) => t._id));
  return {
    subjects: subjects.length,
    topics: topics.length,
    root: topics.filter((t) => !t.parentTopicId || !ids.has(t.parentTopicId)).length,
    linked: topics.filter((t) => t.linkedTopics && t.linkedTopics.length > 0).length,
  };
}
