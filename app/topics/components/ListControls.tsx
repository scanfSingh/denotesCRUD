"use client";

import { useId } from "react";
import type { SortKey } from "@/lib/topics/sort";
import { BTN_SECONDARY, FOCUS_RING, INPUT_CLASS } from "./styles";

export type ReadLayout = "list" | "tree";

interface ListControlsProps {
  shown: number;
  total: number;
  sort: SortKey;
  onSortChange: (key: SortKey) => void;
  layout: ReadLayout;
  onLayoutChange: (layout: ReadLayout) => void;
  onExpandAll: () => void;
  onCollapseAll: () => void;
}

export default function ListControls({
  shown,
  total,
  sort,
  onSortChange,
  layout,
  onLayoutChange,
  onExpandAll,
  onCollapseAll,
}: ListControlsProps) {
  const sortId = useId();
  const toggle = (active: boolean) =>
    `min-h-11 md:min-h-8 flex-1 px-3 rounded-md text-sm ${FOCUS_RING} ${
      active
        ? "bg-white dark:bg-gray-900 font-semibold text-indigo-700 dark:text-indigo-300 shadow-sm"
        : "font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
    }`;

  return (
    <div className="flex flex-col gap-3 pb-3">
      <div className="flex items-end gap-2">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <label htmlFor={sortId} className="text-xs font-medium text-gray-600 dark:text-gray-400">
            Sort by
          </label>
          <select
            id={sortId}
            value={sort}
            onChange={(e) => onSortChange(e.target.value as SortKey)}
            disabled={layout === "tree"}
            className={INPUT_CLASS}
          >
            <option value="title">Title A-Z</option>
            <option value="updated">Recently updated</option>
            <option value="created">Recently created</option>
          </select>
        </div>
        <div role="group" aria-label="Layout" className="inline-flex rounded-lg bg-gray-100 dark:bg-gray-700 p-0.5">
          <button type="button" aria-pressed={layout === "list"} onClick={() => onLayoutChange("list")} className={toggle(layout === "list")}>
            List view
          </button>
          <button type="button" aria-pressed={layout === "tree"} onClick={() => onLayoutChange("tree")} className={toggle(layout === "tree")}>
            Tree view
          </button>
        </div>
      </div>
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
      <p className="text-sm text-gray-600 dark:text-gray-400">{`Showing ${shown} of ${total} topics`}</p>
    </div>
  );
}
