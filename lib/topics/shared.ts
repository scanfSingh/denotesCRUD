import type { SharedTopic, Topic } from "@/app/actions";

/** Value of the Topics subject filter that selects the "Shared with me" source. Never a valid Mongo id. */
export const SHARED_FILTER = "shared";

/** A topic shared with the current user, plus who shared it and when. Always read-only. */
export interface SharedTopicItem extends Topic {
  sharedBy: string;
  sharedByName: string;
  sharedAt?: Date | string;
}

export interface SharerGroup {
  sharedBy: string;
  sharedByName: string;
  items: SharedTopicItem[];
}

const time = (value: Date | string | undefined) => {
  if (!value) return 0;
  const t = new Date(value).getTime();
  return Number.isNaN(t) ? 0 : t;
};

/**
 * Flattens shares into one item per topic id. The newest share wins when a topic was shared more
 * than once (same rule as `sharedSummary`); the result is ordered newest share first.
 */
export function flattenShared(shares: SharedTopic[]): SharedTopicItem[] {
  const sorted = [...shares].sort((a, b) => time(b.createdAt) - time(a.createdAt));
  const seen = new Set<string>();
  const items: SharedTopicItem[] = [];
  for (const share of sorted) {
    for (const topic of share.topics ?? []) {
      const id = topic._id ?? `${share._id}:${topic.title}`;
      if (seen.has(id)) continue;
      seen.add(id);
      items.push({
        ...topic,
        _id: id,
        sharedBy: share.sharedBy,
        sharedByName: share.sharedByName || "Unknown",
        sharedAt: share.createdAt ?? topic.createdAt,
      });
    }
  }
  return items;
}

/** Search (title and description, case-insensitive), like `filterTopics`. */
export function filterShared(items: SharedTopicItem[], query: string): SharedTopicItem[] {
  const needle = query.toLowerCase();
  if (!needle) return items;
  return items.filter(
    (t) => t.title.toLowerCase().includes(needle) || !!t.description?.toLowerCase().includes(needle)
  );
}

/** Groups items by sharer, keeping first-seen order of sharers and of items within a group. */
export function groupBySharer(items: SharedTopicItem[]): SharerGroup[] {
  const groups = new Map<string, SharerGroup>();
  for (const item of items) {
    let group = groups.get(item.sharedBy);
    if (!group) {
      group = { sharedBy: item.sharedBy, sharedByName: item.sharedByName, items: [] };
      groups.set(item.sharedBy, group);
    }
    group.items.push(item);
  }
  return Array.from(groups.values());
}
