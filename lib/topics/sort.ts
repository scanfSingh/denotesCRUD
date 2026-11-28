import type { Topic } from "@/app/actions";

export type SortKey = "title" | "updated" | "created";

const time = (value: Date | string | undefined): number | null => {
  if (!value) return null;
  const n = new Date(value).getTime();
  return Number.isNaN(n) ? null : n;
};

/** Returns a new, stably sorted array. Timestamps sort newest first; missing ones go last. */
export function sortTopics(topics: Topic[], key: SortKey = "title"): Topic[] {
  const indexed = topics.map((topic, index) => ({ topic, index }));
  indexed.sort((a, b) => {
    let result = 0;
    if (key === "title") {
      result = a.topic.title.localeCompare(b.topic.title);
    } else {
      const field = key === "updated" ? "updatedAt" : "createdAt";
      const ta = time(a.topic[field]);
      const tb = time(b.topic[field]);
      if (ta === null && tb === null) result = 0;
      else if (ta === null) result = 1;
      else if (tb === null) result = -1;
      else result = tb - ta;
    }
    return result !== 0 ? result : a.index - b.index;
  });
  return indexed.map((x) => x.topic);
}
