"use client";

import { useId } from "react";
import type { SortKey } from "@/lib/topics/sort";
import { BTN_SECONDARY, FOCUS_RING, INPUT_CLASS } from "./styles";

export type ReadLayout = "grid" | "tree";

interface ReadToolbarProps {
  heading: string;
  shown: number;
  total: number;
  sort: SortKey;
  onSortChange: (key: SortKey) => void;
  layout: ReadLayout;
  onLayoutChange: (layout: ReadLayout) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}

export default function ReadToolbar({
  heading,
  shown,
  total,
  sort,
  onSortChange,
  layout,
  onLayoutChange,
  onExpandAll,
  onCollapseAll,
}: ReadToolbarProps) {
  const sortId = useId();
  const toggle = (active: boolean) =>
    `min-h-11 md:min-h-8 px-3 rounded-md text-sm ${FOCUS_RING} ${
      active
        ? "bg-white dark:bg-gray-900 font-semibold text-indigo-700 dark:text-indigo-300 shadow-sm"
        : "font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
    }`;

  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 className="text-lg font-semibold text-gray-900 dark:text-white">{heading}</h2>
        <p className="text-sm text-gray-600 dark:text-gray-400">{`Showing ${shown} of ${total} topics`}</p>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        {layout === "tree" && (
          <div className="flex gap-1">
            <button type="button" onClick={onExpandAll} className={BTN_SECONDARY}>
              Expand all
            </button>
            <button type="button" onClick={onCollapseAll} className={BTN_SECONDARY}>
              Collapse all
            </button>
          </div>
        )}
        <div className="flex flex-col gap-1">
          <label htmlFor={sortId} className="text-xs font-medium text-gray-600 dark:text-gray-400">
            Sort by
          </label>
          <select
            id={sortId}
            value={sort}
            onChange={(e) => onSortChange(e.target.value as SortKey)}
            disabled={layout === "tree"}
            className={`${INPUT_CLASS} !w-auto`}
          >
            <option value="title">Title A-Z</option>
            <option value="updated">Recently updated</option>
            <option value="created">Recently created</option>
          </select>
        </div>
        <div role="group" aria-label="Layout" className="inline-flex rounded-lg bg-gray-100 dark:bg-gray-700 p-0.5">
          <button type="button" aria-pressed={layout === "grid"} onClick={() => onLayoutChange("grid")} className={toggle(layout === "grid")}>
            Grid
          </button>
          <button type="button" aria-pressed={layout === "tree"} onClick={() => onLayoutChange("tree")} className={toggle(layout === "tree")}>
            Tree
          </button>
        </div>
      </div>
    </div>
  );
}
