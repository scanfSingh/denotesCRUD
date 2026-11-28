import type { Topic, Subject } from "@/app/actions";

export interface TopicNode extends Topic {
  children?: TopicNode[];
}

export type CountMode = "direct" | "inherited";

export interface SubjectCounts {
  all: number;
  bySubject: Record<string, number>;
  unassigned: number;
}

/** Hierarchical tree, siblings sorted by title. A topic whose parent is missing becomes a root. */
export function buildTree(topics: Topic[]): TopicNode[] {
  const topicMap = new Map<string, TopicNode>();
  const rootTopics: TopicNode[] = [];

  topics.forEach((topic) => topicMap.set(topic._id!, { ...topic, children: [] }));
  topics.forEach((topic) => {
    const node = topicMap.get(topic._id!)!;
    if (topic.parentTopicId && topicMap.has(topic.parentTopicId)) {
      const parent = topicMap.get(topic.parentTopicId)!;
      if (!parent.children) parent.children = [];
      parent.children.push(node);
    } else {
      rootTopics.push(node);
    }
  });

  const sortNodes = (nodes: TopicNode[]) => {
    nodes.sort((a, b) => a.title.localeCompare(b.title));
    nodes.forEach((node) => {
      if (node.children) sortNodes(node.children);
    });
  };
  sortNodes(rootTopics);
  return rootTopics;
}

/** The subject of a topic, inherited from the nearest ancestor that has one. */
export function getTopicSubject(topic: Topic, topics: Topic[]): string | undefined {
  const seen = new Set<string>();
  let current: Topic | undefined = topic;
  while (current) {
    if (current.subjectId) return current.subjectId;
    if (!current.parentTopicId || (current._id && seen.has(current._id))) return undefined;
    if (current._id) seen.add(current._id);
    const parentId: string = current.parentTopicId;
    current = topics.find((t) => t._id === parentId);
  }
  return undefined;
}

/** Path from the root down to (and including) the topic with the given id. */
export function getBreadcrumb(topicId: string | undefined, topics: Topic[]): Topic[] {
  if (!topicId) return [];
  const path: Topic[] = [];
  const seen = new Set<string>();
  let current = topics.find((t) => t._id === topicId);
  while (current && !seen.has(current._id!)) {
    seen.add(current._id!);
    path.unshift(current);
    const parentId: string | undefined = current.parentTopicId;
    current = parentId ? topics.find((t) => t._id === parentId) : undefined;
  }
  return path;
}

/** Ids of every topic below the given one (not including itself). */
export function getDescendantIds(topicId: string, topics: Topic[]): Set<string> {
  const result = new Set<string>();
  const queue = [topicId];
  while (queue.length > 0) {
    const id = queue.shift()!;
    topics.forEach((t) => {
      if (t.parentTopicId === id && t._id && !result.has(t._id)) {
        result.add(t._id);
        queue.push(t._id);
      }
    });
  }
  result.delete(topicId);
  return result;
}

export interface FilterOptions {
  query: string;
  /** null = all, "unassigned" = no subject, or a subject id. */
  subjectFilter: string | null;
  /** How a topic's subject is resolved. Both views currently filter with "inherited". */
  subjectMatch?: CountMode;
}

/** Search (title and description, case-insensitive) plus subject filter. */
export function filterTopics(topics: Topic[], options: FilterOptions): Topic[] {
  const { query, subjectFilter, subjectMatch = "inherited" } = options;
  const needle = query.toLowerCase();
  const subjectOf = (t: Topic) =>
    subjectMatch === "direct" ? t.subjectId || undefined : getTopicSubject(t, topics);

  return topics.filter((t) => {
    const matchesSearch =
      t.title.toLowerCase().includes(needle) || !!t.description?.toLowerCase().includes(needle);
    let matchesSubject = true;
    if (subjectFilter === "unassigned") matchesSubject = !subjectOf(t);
    else if (subjectFilter !== null) matchesSubject = subjectOf(t) === subjectFilter;
    return matchesSearch && matchesSubject;
  });
}

/**
 * Subject counts for the rail. Edit mode counts a topic only under its own subject ("direct");
 * Read-only mode also counts topics that inherit a subject from an ancestor ("inherited").
 */
export function countBySubject(topics: Topic[], subjects: Subject[], mode: CountMode): SubjectCounts {
  const subjectOf = (t: Topic) =>
    mode === "direct" ? t.subjectId || undefined : getTopicSubject(t, topics);
  const bySubject: Record<string, number> = {};
  subjects.forEach((s) => {
    bySubject[s._id!] = topics.filter((t) => subjectOf(t) === s._id).length;
  });
  return {
    all: topics.length,
    bySubject,
    unassigned: topics.filter((t) => !subjectOf(t)).length,
  };
}
