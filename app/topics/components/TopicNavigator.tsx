"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Subject } from "@/app/actions";
import type { SubjectCounts } from "@/lib/topics/tree";
import type { TopicStats } from "@/lib/topics/stats";
import StatLine from "./StatLine";
import SubjectOptionsMenu from "./SubjectOptionsMenu";
import useIsDesktop from "./useIsDesktop";
import { SHARED_FILTER } from "@/lib/topics/shared";
import { FOCUS_RING, INPUT_CLASS } from "./styles";

interface TopicNavigatorProps {
  subjects: Subject[];
  counts: SubjectCounts;
  /** null = All, "unassigned", "shared" (Shared with me), or a subject id. */
  active: string | null;
  onSelect: (value: string | null) => void;
  showUnassigned?: boolean;
  /** Edit mode only: when passed, the Subject options menu is rendered. */
  onAddSubject?: () => void;
  onEditSubject?: (subject: Subject) => void;
  onDeleteSubject?: (subjectId: string) => void;
  /** Read mode passes false: no collapse control. */
  collapsible?: boolean;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
  stats: TopicStats;
  /** When set, adds a "Shared with me (n)" option. The count never feeds `counts` or `stats`. */
  sharedCount?: number;
  ariaLabel?: string;
  /** Edit mode: heading row "<topicsHeading> · n" with Select all and the below-lg tree disclosure. */
  topicsHeading?: { count: number };
  selectAll?: { label: string; onClick: () => void; visible: boolean };
  children?: ReactNode;
}

const ICON_BTN = `inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-900 dark:hover:text-white md:min-h-9 md:min-w-9 ${FOCUS_RING}`;

export default function TopicNavigator({
  subjects,
  counts,
  active,
  onSelect,
  showUnassigned = counts.unassigned > 0,
  onAddSubject,
  onEditSubject,
  onDeleteSubject,
  collapsible = true,
  collapsed = false,
  onCollapsedChange,
  stats,
  sharedCount,
  ariaLabel = "Topic navigator",
  topicsHeading,
  selectAll,
  children,
}: TopicNavigatorProps) {
  const uid = useId();
  const panelId = `${uid}-panel`;
  const selectId = `${uid}-subject`;
  const isDesktop = useIsDesktop();
  const [treeOpen, setTreeOpen] = useState(true);
  const collapseRef = useRef<HTMLButtonElement>(null);
  const expandRef = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef(false);

  const canCollapse = collapsible && isDesktop;
  const isCollapsed = canCollapse && collapsed;

  // After a user-initiated toggle, focus the counterpart button (never on load or a restored preference).
  useEffect(() => {
    if (!pendingFocus.current) return;
    pendingFocus.current = false;
    if (isCollapsed) expandRef.current?.focus();
    else collapseRef.current?.focus();
  }, [isCollapsed]);

  if (isCollapsed) {
    return (
      <aside
        aria-label={ariaLabel}
        className="flex min-w-0 flex-col items-center border-r border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 py-3"
      >
        <button
          ref={expandRef}
          type="button"
          aria-label="Expand navigator"
          aria-expanded={false}
          aria-controls={panelId}
          onClick={() => {
            pendingFocus.current = true;
            onCollapsedChange?.(false);
          }}
          className={ICON_BTN}
        >
          <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
          </svg>
        </button>
      </aside>
    );
  }

  const activeSubject = active && active !== "unassigned" && active !== SHARED_FILTER ? subjects.find((s) => s._id === active) : undefined;
  const dotColor = activeSubject?.color || (activeSubject ? "#6366f1" : undefined);

  return (
    <aside
      aria-label={ariaLabel}
      className="flex min-h-0 min-w-0 flex-col border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 lg:border-b-0 lg:border-r"
    >
      <div className="flex items-center gap-1 border-b border-gray-100 dark:border-gray-700 p-3">
        <div className="relative min-w-0 flex-1">
          <label htmlFor={selectId} className="sr-only">
            Subject
          </label>
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-2 w-2 -translate-y-1/2 rounded-sm bg-gray-400 dark:bg-gray-500"
            style={dotColor ? { backgroundColor: dotColor } : undefined}
          />
          <select
            id={selectId}
            value={active ?? ""}
            onChange={(e) => onSelect(e.target.value === "" ? null : e.target.value)}
            className={`${INPUT_CLASS} pl-7`}
          >
            <option value="">{`All topics (${counts.all})`}</option>
            {subjects.map((s) => (
              <option key={s._id} value={s._id}>
                {`${s.title} (${counts.bySubject[s._id!] ?? 0})`}
              </option>
            ))}
            {showUnassigned && <option value="unassigned">{`Unassigned (${counts.unassigned})`}</option>}
            {sharedCount !== undefined && (
              <option value={SHARED_FILTER}>{`Shared with me (${sharedCount})`}</option>
            )}
          </select>
        </div>
        {onAddSubject && active !== SHARED_FILTER && (
          <SubjectOptionsMenu
            onAdd={onAddSubject}
            onEdit={activeSubject && onEditSubject ? () => onEditSubject(activeSubject) : undefined}
            onDelete={activeSubject && onDeleteSubject ? () => onDeleteSubject(activeSubject._id!) : undefined}
          />
        )}
        {canCollapse && (
          <button
            ref={collapseRef}
            type="button"
            aria-label="Collapse navigator"
            aria-expanded={true}
            aria-controls={panelId}
            onClick={() => {
            pendingFocus.current = true;
            onCollapsedChange?.(true);
          }}
            className={ICON_BTN}
          >
            <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
            </svg>
          </button>
        )}
      </div>

      <div id={panelId} className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3">
        {topicsHeading && (
          <div className="mb-2 flex items-center justify-between gap-2 px-1">
            <h2 className="min-w-0 truncate text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">
              {`Topics · ${topicsHeading.count}`}
            </h2>
            <div className="flex shrink-0 items-center gap-1">
              {selectAll?.visible && (
                <button
                  type="button"
                  onClick={selectAll.onClick}
                  className={`min-h-11 rounded px-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline md:min-h-8 ${FOCUS_RING}`}
                >
                  {selectAll.label}
                </button>
              )}
              <button
                type="button"
                aria-expanded={treeOpen}
                aria-controls={`${uid}-tree`}
                onClick={() => setTreeOpen((o) => !o)}
                className={`min-h-11 rounded px-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:underline lg:hidden ${FOCUS_RING}`}
              >
                {treeOpen ? "Hide tree" : "Show tree"}
              </button>
            </div>
          </div>
        )}
        <div id={`${uid}-tree`} className={treeOpen || !topicsHeading ? "min-h-0 flex-1" : "hidden lg:block lg:min-h-0 lg:flex-1"}>
          {children}
        </div>
      </div>

      <div className="border-t border-gray-100 dark:border-gray-700 px-3 py-2">
        <StatLine stats={stats} />
      </div>
    </aside>
  );
}
