"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { AdminUser } from "@/app/actions";
import {
  PAGE_SIZE,
  filterUsers,
  paginate,
  segmentCounts,
  sortUsers,
  type UserSegment,
  type UserSort,
} from "@/lib/admin/users";
import UserDetailsPanel from "./UserDetailsPanel";
import UsersTable from "./UsersTable";
import { BTN_OUTLINE, INPUT, SEGMENT_GROUP, segmentClass, FOCUS } from "./ui";

interface UsersClientProps {
  users: AdminUser[];
  /** Signed-in admin's id, used only to explain why self-removal is disabled. */
  currentUserId: string | null;
}

const SORTS: { value: UserSort; label: string }[] = [
  { value: "newest", label: "Newest first" },
  { value: "oldest", label: "Oldest first" },
  { value: "content", label: "Most content" },
  { value: "name", label: "Name A-Z" },
];

export default function UsersClient({ users, currentUserId }: UsersClientProps) {
  const [query, setQuery] = useState("");
  const [segment, setSegment] = useState<UserSegment>("all");
  const [sort, setSort] = useState<UserSort>("newest");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  const buttonRefs = useRef<Map<string, HTMLButtonElement>>(new Map());
  const headingRef = useRef<HTMLHeadingElement>(null);

  const counts = useMemo(() => segmentCounts(users), [users]);
  const visible = useMemo(
    () => sortUsers(filterUsers(users, { query, segment }), sort),
    [users, query, segment, sort]
  );
  const pg = paginate(visible, page, PAGE_SIZE);

  // Derived from props by id so a role change (new props) shows up here.
  const selected = selectedId ? users.find((u) => u._id === selectedId) ?? null : null;

  // On phones the panel sits below the table: move focus to it when opened.
  useEffect(() => {
    if (!selectedId) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(max-width: 767px)").matches) {
      headingRef.current?.focus();
    }
  }, [selectedId]);

  const reset = () => setPage(1);

  const close = () => {
    const id = selectedId;
    setSelectedId(null);
    if (id) buttonRefs.current.get(id)?.focus();
  };

  const filtersActive = query.trim() !== "" || segment !== "all";

  const segments: { value: UserSegment; label: string }[] = [
    { value: "all", label: "All" },
    { value: "verified", label: "Verified" },
    { value: "unverified", label: "Unverified" },
    { value: "admins", label: "Admins" },
  ];

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
          Users
        </h1>
        <p className="text-sm text-slate-300">Full emails are shown here because this page is admin-only.</p>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="max-w-md flex-1 basis-72">
          <label htmlFor="user-search" className="sr-only">
            Search users
          </label>
          <input
            id="user-search"
            type="search"
            value={query}
            placeholder="Search name or email"
            onChange={(e) => {
              setQuery(e.target.value);
              reset();
            }}
            className={INPUT}
          />
        </div>
        <div role="group" aria-label="Filter users" className={SEGMENT_GROUP}>
          {segments.map((s) => (
            <button
              key={s.value}
              type="button"
              aria-pressed={segment === s.value}
              onClick={() => {
                setSegment(s.value);
                reset();
              }}
              className={segmentClass(segment === s.value)}
            >
              {s.label} {counts[s.value]}
            </button>
          ))}
        </div>
        <label className="ml-auto flex items-center gap-2 text-sm text-slate-300">
          Sort
          <select
            value={sort}
            onChange={(e) => {
              setSort(e.target.value as UserSort);
              reset();
            }}
            className={`min-h-11 rounded-lg border border-slate-600 bg-slate-900 px-2 text-sm text-slate-50 ${FOCUS}`}
          >
            {SORTS.map((s) => (
              <option key={s.value} value={s.value}>
                {s.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div role="status" aria-live="polite" className="sr-only">
        {`${visible.length} ${visible.length === 1 ? "user matches" : "users match"}. ${message}`}
      </div>
      {message ? <p className="text-sm text-emerald-300">{message}</p> : null}

      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-[999_1_560px] overflow-hidden rounded-xl border border-slate-800">
          {pg.total === 0 ? (
            <div className="flex flex-col items-start gap-3 p-6">
              <p className="text-sm">No users match.</p>
              {filtersActive ? (
                <button
                  type="button"
                  className={BTN_OUTLINE}
                  onClick={() => {
                    setQuery("");
                    setSegment("all");
                    reset();
                  }}
                >
                  Clear filters
                </button>
              ) : null}
            </div>
          ) : (
            <UsersTable users={pg.items} selectedId={selected?._id ?? null} onSelect={setSelectedId} buttonRefs={buttonRefs} />
          )}
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-800 px-4 py-2 text-sm text-slate-300">
            <span>{`Showing ${pg.from}-${pg.to} of ${pg.total}`}</span>
            <button
              type="button"
              className={`${BTN_OUTLINE} ml-auto`}
              disabled={pg.page <= 1}
              onClick={() => setPage(pg.page - 1)}
            >
              Previous
            </button>
            <button
              type="button"
              className={BTN_OUTLINE}
              disabled={pg.page >= pg.pageCount}
              onClick={() => setPage(pg.page + 1)}
            >
              Next
            </button>
          </div>
        </div>

        {selected ? (
          <div className="min-w-0 flex-1 basis-72">
            <UserDetailsPanel
              key={selected._id}
              ref={headingRef}
              user={selected}
              currentUserId={currentUserId}
              adminCount={counts.admins}
              onClose={close}
              onRoleChanged={setMessage}
            />
          </div>
        ) : null}
      </div>
    </div>
  );
}
