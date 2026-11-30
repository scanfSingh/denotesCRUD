import type { AdminUser } from "@/app/actions";

/** Pure helpers for the admin Users section (no I/O, safe on server and client). */

export type UserSegment = "all" | "verified" | "unverified" | "admins";
export type UserSort = "newest" | "oldest" | "content" | "name";

export const PAGE_SIZE = 25;

export function userContentCount(u: AdminUser): number {
  return (u.topicsCount ?? 0) + (u.notesCount ?? 0) + (u.tasksCount ?? 0);
}

/** Verified means exactly `emailVerified === true` (matches getAdminStats). */
export function isVerified(u: AdminUser): boolean {
  return u.emailVerified === true;
}

export function segmentCounts(users: AdminUser[]): Record<UserSegment, number> {
  let verified = 0;
  let admins = 0;
  for (const u of users) {
    if (isVerified(u)) verified += 1;
    if (u.isAdmin) admins += 1;
  }
  return {
    all: users.length,
    verified,
    unverified: users.length - verified,
    admins,
  };
}

export function filterUsers(
  users: AdminUser[],
  { query, segment }: { query: string; segment: UserSegment }
): AdminUser[] {
  const q = query.trim().toLowerCase();
  return users.filter((u) => {
    if (segment === "verified" && !isVerified(u)) return false;
    if (segment === "unverified" && isVerified(u)) return false;
    if (segment === "admins" && !u.isAdmin) return false;
    if (!q) return true;
    return (
      (u.name ?? "").toLowerCase().includes(q) ||
      (u.email ?? "").toLowerCase().includes(q)
    );
  });
}

function time(d: Date | string | undefined): number | null {
  if (!d) return null;
  const t = new Date(d).getTime();
  return Number.isNaN(t) ? null : t;
}

/** Returns a new array; never mutates the input. Array.sort is stable. */
export function sortUsers(users: AdminUser[], sort: UserSort): AdminUser[] {
  const copy = [...users];
  const byDate = (dir: 1 | -1) => (a: AdminUser, b: AdminUser) => {
    const ta = time(a.createdAt);
    const tb = time(b.createdAt);
    if (ta === null && tb === null) return 0;
    if (ta === null) return 1; // missing dates always last
    if (tb === null) return -1;
    return (ta - tb) * dir;
  };
  switch (sort) {
    case "newest":
      return copy.sort(byDate(-1));
    case "oldest":
      return copy.sort(byDate(1));
    case "content":
      return copy.sort((a, b) => {
        const diff = userContentCount(b) - userContentCount(a);
        return diff !== 0 ? diff : byDate(-1)(a, b);
      });
    case "name":
      return copy.sort((a, b) =>
        (a.name ?? "").localeCompare(b.name ?? "", "en", { sensitivity: "base" })
      );
    default:
      return copy;
  }
}

export interface Page<T> {
  items: T[];
  page: number;
  pageCount: number;
  total: number;
  /** 1-based inclusive range shown; 0-0 when empty. */
  from: number;
  to: number;
}

/** Clamps `page` into range (1-based). */
export function paginate<T>(items: T[], page: number, pageSize: number = PAGE_SIZE): Page<T> {
  const total = items.length;
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const safe = Math.min(Math.max(1, Math.floor(page) || 1), pageCount);
  const start = (safe - 1) * pageSize;
  const slice = items.slice(start, start + pageSize);
  return {
    items: slice,
    page: safe,
    pageCount,
    total,
    from: total === 0 ? 0 : start + 1,
    to: start + slice.length,
  };
}

export function initials(name: string | undefined): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

const joinedFormat = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "UTC" });

export function formatJoined(date: Date | string | undefined | null): string {
  if (!date) return "Unknown";
  const d = new Date(date);
  if (Number.isNaN(d.getTime())) return "Unknown";
  return joinedFormat.format(d);
}

/** Whole percent; "0" when total is 0 (never NaN). */
export function verifiedPercent(verified: number, total: number): number {
  if (!total) return 0;
  return Math.round((verified / total) * 100);
}
