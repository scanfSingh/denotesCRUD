/**
 * Pure helpers behind the signed-in home dashboard. No I/O: the section
 * components feed these with data from the existing server actions.
 */
import type { SharedTopic, Subject, Task, Topic } from "@/app/actions";

type DateLike = Date | string | number | null | undefined;

function toDate(value: DateLike): Date | null {
  if (value === null || value === undefined || value === "") return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function getFirstName(name?: string | null): string {
  return (name ?? "").trim().split(/\s+/)[0] ?? "";
}

export function getGreeting(now: Date = new Date()): string {
  const hour = now.getHours();
  if (hour < 5) return "Still up";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "just now", "N min ago", "N h ago", "Yesterday", "N days ago" (< 7), else "Nov 21". "" if invalid. */
export function formatRelativeTime(value: DateLike, now: Date = new Date()): string {
  const d = toDate(value);
  if (!d) return "";
  const diffMs = now.getTime() - d.getTime();
  const minutes = Math.floor(diffMs / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days} days ago`;
  return `${SHORT_MONTHS[d.getMonth()]} ${d.getDate()}`;
}

export function getInitials(name?: string | null): string {
  const initials = (name ?? "")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((n) => n[0])
    .join("")
    .toUpperCase()
    .slice(0, 2);
  return initials || "?";
}

// Solid colours only: `.mono *` forces gradient stops to black, so avatars
// must not use gradients. Text/background pairs are >= 4.5:1.
const AVATAR_COLORS = [
  "bg-blue-900 text-blue-100",
  "bg-purple-900 text-purple-100",
  "bg-indigo-900 text-indigo-100",
  "bg-teal-900 text-teal-100",
  "bg-rose-900 text-rose-100",
  "bg-amber-900 text-amber-100",
];

export function avatarColor(name?: string | null): string {
  const s = name ?? "";
  let hash = 0;
  for (let i = 0; i < s.length; i++) hash = (hash * 31 + s.charCodeAt(i)) >>> 0;
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

/**
 * Plain-text version of an HTML fragment (tags removed, entities decoded, whitespace collapsed).
 * The result can contain literal "<" (decoded from "&lt;"), so it is text only: render it as a
 * React text node, never through a raw-HTML sink (enforced by noRawHtmlSinks.test.ts).
 */
export function stripHtml(html?: string | null): string {
  return (html ?? "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

export interface RecentTopic {
  id: string;
  title: string;
  subjectName: string | null;
  subjectColor: string | null;
  at: Date | null;
}

/** The `limit` most recently updated topics (fallback `createdAt`), with their subject. */
export function recentTopics(topics: Topic[], subjects: Subject[], limit = 5): RecentTopic[] {
  const bySubject = new Map(subjects.map((s) => [s._id, s]));
  return topics
    .filter((t) => Boolean(t._id))
    .map((t) => ({ t, at: toDate(t.updatedAt) ?? toDate(t.createdAt) }))
    .sort((a, b) => (b.at?.getTime() ?? 0) - (a.at?.getTime() ?? 0))
    .slice(0, limit)
    .map(({ t, at }) => {
      const subject = t.subjectId ? bySubject.get(t.subjectId) : undefined;
      return {
        id: t._id as string,
        title: t.title,
        subjectName: subject?.title ?? null,
        subjectColor: subject?.color ?? null,
        at,
      };
    });
}

export function taskSummary(tasks: Task[]): { open: number; done: number } {
  const done = tasks.filter((t) => t.completed).length;
  return { open: tasks.length - done, done };
}

export interface SharedCard {
  id: string;
  title: string;
  excerpt: string;
  sharerName: string;
  at: Date | null;
}

/** De-duplicated shared topics (newest share first), plus the number of distinct sharers. */
export function sharedSummary(shares: SharedTopic[]): { topicCount: number; peopleCount: number; cards: SharedCard[] } {
  const sorted = [...shares].sort(
    (a, b) => (toDate(b.createdAt)?.getTime() ?? 0) - (toDate(a.createdAt)?.getTime() ?? 0)
  );
  const seen = new Set<string>();
  const cards: SharedCard[] = [];
  for (const share of sorted) {
    for (const topic of share.topics ?? []) {
      const id = topic._id ?? `${share._id}:${topic.title}`;
      if (seen.has(id)) continue;
      seen.add(id);
      cards.push({
        id,
        title: topic.title,
        excerpt: stripHtml(topic.description),
        sharerName: share.sharedByName || "Unknown",
        at: toDate(share.createdAt) ?? toDate(topic.createdAt),
      });
    }
  }
  return {
    topicCount: cards.length,
    peopleCount: new Set(shares.map((s) => s.sharedBy)).size,
    cards,
  };
}

/** Mean of the trend scores to 1 decimal; null when there are no scored interviews. */
export function interviewAverage(trend: { score: number }[]): { average: number | null; count: number } {
  if (trend.length === 0) return { average: null, count: 0 };
  const mean = trend.reduce((sum, p) => sum + p.score, 0) / trend.length;
  return { average: Math.round(mean * 10) / 10, count: trend.length };
}
