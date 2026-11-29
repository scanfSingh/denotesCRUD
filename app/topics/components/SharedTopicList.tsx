"use client";

import { groupBySharer, type SharedTopicItem } from "@/lib/topics/shared";
import { formatTopicDate } from "@/lib/topics/text";
import { FOCUS_RING } from "./styles";

interface SharedTopicListProps {
  /** Shared topics to show, already filtered. */
  items: SharedTopicItem[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join("") || "?"
  );
}

/** Read-only list of shared topics grouped by sharer. Has no selection, edit or share controls. */
export default function SharedTopicList({ items, selectedId, onSelect }: SharedTopicListProps) {
  const groups = groupBySharer(items);
  return (
    <div data-testid="shared-list" className="flex flex-col gap-3">
      {groups.map((group) => (
        <section key={group.sharedBy} aria-label={`Shared by ${group.sharedByName}`}>
          <h3 className="mb-1 flex items-center gap-2 px-1 text-xs font-semibold text-gray-700 dark:text-gray-300">
            <span
              aria-hidden="true"
              className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-100 dark:bg-indigo-900/40 text-[10px] font-bold text-indigo-800 dark:text-indigo-200"
            >
              {initials(group.sharedByName)}
            </span>
            {group.sharedByName}
          </h3>
          <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
            {group.items.map((item) => {
              const selected = selectedId === item._id;
              const date = formatTopicDate(item.sharedAt);
              return (
                <li key={item._id}>
                  <button
                    type="button"
                    data-topic-id={item._id}
                    aria-current={selected ? "true" : undefined}
                    onClick={() => onSelect(item._id!)}
                    className={`flex w-full min-h-11 items-start gap-2 border-l-[3px] px-3 py-2 text-left transition-colors md:min-h-9 ${FOCUS_RING} ${
                      selected
                        ? "border-indigo-600 dark:border-indigo-400 bg-indigo-50 dark:bg-indigo-900/30"
                        : "border-transparent hover:bg-gray-50 dark:hover:bg-gray-700/50"
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-sm text-gray-900 dark:text-white ${selected ? "font-bold" : "font-medium"}`}
                      >
                        {item.title}
                      </span>
                      <span className="block truncate text-xs text-gray-600 dark:text-gray-400">
                        {`Shared by ${item.sharedByName}${date ? ` · ${date}` : ""}`}
                      </span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
