"use client";

import type { Subject } from "@/app/actions";
import type { SubjectCounts } from "@/lib/topics/tree";
import { FOCUS_RING } from "./styles";

interface SubjectRailProps {
  subjects: Subject[];
  counts: SubjectCounts;
  /** null = All, "unassigned", or a subject id. */
  active: string | null;
  onSelect: (value: string | null) => void;
  /** Edit mode only. */
  onAddSubject?: () => void;
  showUnassigned?: boolean;
}

const ITEM =
  "flex shrink-0 snap-start items-center gap-2.5 rounded-lg px-2.5 min-h-11 md:min-h-9 text-sm whitespace-nowrap lg:w-full text-left transition-colors ";

export default function SubjectRail({
  subjects,
  counts,
  active,
  onSelect,
  onAddSubject,
  showUnassigned = counts.unassigned > 0,
}: SubjectRailProps) {
  const itemClass = (isActive: boolean) =>
    `${ITEM}${FOCUS_RING} ${
      isActive
        ? "bg-indigo-50 dark:bg-indigo-900/30 font-semibold text-indigo-800 dark:text-indigo-200"
        : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
    }`;

  return (
    <nav aria-label="Subjects" className="min-w-0">
      <div className="mb-1 hidden items-center justify-between px-2 lg:flex">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">Subjects</h2>
      </div>
      <div className="flex gap-1 overflow-x-auto snap-x pb-1 lg:flex-col lg:overflow-visible lg:pb-0">
        <button type="button" aria-pressed={active === null} onClick={() => onSelect(null)} className={itemClass(active === null)}>
          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-sm bg-gray-400 dark:bg-gray-500" />
          <span className="lg:flex-1">All topics</span>
          <span className="text-xs text-gray-600 dark:text-gray-400">{counts.all}</span>
        </button>

        {subjects.map((subject) => {
          const isActive = active === subject._id;
          return (
            <button
              key={subject._id}
              type="button"
              aria-pressed={isActive}
              onClick={() => onSelect(subject._id!)}
              className={itemClass(isActive)}
            >
              <span
                aria-hidden="true"
                className="h-2 w-2 shrink-0 rounded-sm"
                style={{ backgroundColor: subject.color || "#6366f1" }}
              />
              <span className="min-w-0 truncate lg:flex-1">{subject.title}</span>
              <span className="text-xs text-gray-600 dark:text-gray-400">{counts.bySubject[subject._id!] ?? 0}</span>
            </button>
          );
        })}

        {showUnassigned && (
          <button
            type="button"
            aria-pressed={active === "unassigned"}
            onClick={() => onSelect("unassigned")}
            className={itemClass(active === "unassigned")}
          >
            <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-sm bg-gray-300 dark:bg-gray-600" />
            <span className="lg:flex-1">Unassigned</span>
            <span className="text-xs text-gray-600 dark:text-gray-400">{counts.unassigned}</span>
          </button>
        )}

        {onAddSubject && (
          <button
            type="button"
            aria-label="Add Subject"
            onClick={onAddSubject}
            className={`${ITEM}${FOCUS_RING} text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/30`}
          >
            <svg aria-hidden="true" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
            </svg>
            <span className="hidden xl:inline">Add Subject</span>
          </button>
        )}
      </div>
    </nav>
  );
}
