/** @jest-environment node */
import type { AdminUser } from "@/app/actions";
import {
  filterUsers,
  formatJoined,
  initials,
  isVerified,
  paginate,
  segmentCounts,
  sortUsers,
  userContentCount,
  verifiedPercent,
} from "../users";

const u = (over: Partial<AdminUser>): AdminUser => ({ _id: "x", email: "x@x.com", name: "X", ...over });

const users: AdminUser[] = [
  u({ _id: "1", name: "bob", email: "Bob@Example.com", emailVerified: true, createdAt: new Date("2026-01-02"), topicsCount: 1, notesCount: 1, tasksCount: 1 }),
  u({ _id: "2", name: "Alice", email: "alice@x.org", emailVerified: undefined, createdAt: new Date("2026-03-01"), isAdmin: true, topicsCount: 5 }),
  u({ _id: "3", name: "carol", email: "carol@x.org", emailVerified: new Date() as unknown as boolean, createdAt: undefined }),
  u({ _id: "4", name: "Dave", email: "dave@x.org", emailVerified: true, createdAt: new Date("2026-02-01"), topicsCount: 3 }),
];

describe("verified / segments", () => {
  it("verified means exactly true", () => {
    expect(isVerified(users[0])).toBe(true);
    expect(isVerified(users[1])).toBe(false);
    expect(isVerified(users[2])).toBe(false);
  });

  it("segment counts add up and count admins", () => {
    const c = segmentCounts(users);
    expect(c).toEqual({ all: 4, verified: 2, unverified: 2, admins: 1 });
    expect(c.verified + c.unverified).toBe(c.all);
  });
});

describe("filterUsers", () => {
  it("matches name or email case-insensitively and trims", () => {
    expect(filterUsers(users, { query: "  BOB@example ", segment: "all" }).map((x) => x._id)).toEqual(["1"]);
    expect(filterUsers(users, { query: "ALICE", segment: "all" }).map((x) => x._id)).toEqual(["2"]);
  });

  it("applies segments", () => {
    expect(filterUsers(users, { query: "", segment: "verified" }).map((x) => x._id)).toEqual(["1", "4"]);
    expect(filterUsers(users, { query: "", segment: "unverified" }).map((x) => x._id)).toEqual(["2", "3"]);
    expect(filterUsers(users, { query: "", segment: "admins" }).map((x) => x._id)).toEqual(["2"]);
  });
});

describe("sortUsers", () => {
  const ids = (l: AdminUser[]) => l.map((x) => x._id);
  it("newest and oldest put missing dates last", () => {
    expect(ids(sortUsers(users, "newest"))).toEqual(["2", "4", "1", "3"]);
    expect(ids(sortUsers(users, "oldest"))).toEqual(["1", "4", "2", "3"]);
  });

  it("most content sums counts (undefined as 0) with a createdAt tiebreak", () => {
    expect(userContentCount(users[0])).toBe(3);
    expect(userContentCount(users[2])).toBe(0);
    // 2 -> 5, 1 -> 3, 4 -> 3 (older 1 vs newer 4: newer first), 3 -> 0
    expect(ids(sortUsers(users, "content"))).toEqual(["2", "4", "1", "3"]);
  });

  it("name A-Z is case-insensitive", () => {
    expect(ids(sortUsers(users, "name"))).toEqual(["2", "1", "3", "4"]);
  });

  it("does not mutate the input", () => {
    const before = ids(users);
    sortUsers(users, "name");
    expect(ids(users)).toEqual(before);
  });
});

describe("paginate", () => {
  const items = Array.from({ length: 60 }, (_, i) => i);
  it("returns the right window and range", () => {
    const p = paginate(items, 2, 25);
    expect(p.items[0]).toBe(25);
    expect(p).toMatchObject({ page: 2, pageCount: 3, total: 60, from: 26, to: 50 });
  });
  it("clamps out-of-range pages", () => {
    expect(paginate(items, 99, 25).page).toBe(3);
    expect(paginate(items, 0, 25).page).toBe(1);
    expect(paginate(items, NaN, 25).page).toBe(1);
  });
  it("handles empty lists", () => {
    expect(paginate([], 1, 25)).toMatchObject({ page: 1, pageCount: 1, from: 0, to: 0, total: 0 });
  });
});

describe("initials / formatJoined / verifiedPercent", () => {
  it("builds initials", () => {
    expect(initials("Priya Raman")).toBe("PR");
    expect(initials("madonna")).toBe("MA");
    expect(initials("  ")).toBe("?");
    expect(initials(undefined)).toBe("?");
  });
  it("formats dates in UTC and handles missing/invalid", () => {
    expect(formatJoined(new Date("2026-11-28T23:30:00Z"))).toBe("28 Nov 2026");
    expect(formatJoined(undefined)).toBe("Unknown");
    expect(formatJoined("garbage")).toBe("Unknown");
  });
  it("rounds and never returns NaN", () => {
    expect(verifiedPercent(112, 128)).toBe(88);
    expect(verifiedPercent(0, 0)).toBe(0);
  });
});
