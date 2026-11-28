"use client";

import { useId, useState, type KeyboardEvent } from "react";
import type { Topic } from "@/app/actions";
import { INPUT_CLASS } from "./styles";

interface LinkTopicSearchProps {
  candidates: Topic[];
  onPick: (id: string) => void;
  autoFocus?: boolean;
  /** Called when Escape is pressed while the list is already closed. */
  onClose?: () => void;
}

/** Combobox + listbox over the topics that can still be linked. */
export default function LinkTopicSearch({ candidates, onPick, autoFocus = false, onClose }: LinkTopicSearchProps) {
  const uid = useId();
  const listId = `${uid}-list`;
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = candidates
    .filter((t) => t.title.toLowerCase().includes(query.trim().toLowerCase()))
    .slice(0, 8);
  const showList = open && results.length > 0;

  const pick = (id: string) => {
    onPick(id);
    setQuery("");
    setOpen(false);
    setActive(0);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setOpen(true);
      setActive((i) => Math.min(i + 1, results.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setActive((i) => Math.max(i - 1, 0));
    } else if (e.key === "Enter") {
      // Never submit the surrounding editor form from the link search.
      e.preventDefault();
      if (showList) pick(results[Math.min(active, results.length - 1)]._id!);
    } else if (e.key === "Escape") {
      setOpen(false);
      if (onClose) {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    }
  };

  return (
    <div className="relative">
      <label htmlFor={`${uid}-input`} className="mb-1 block text-xs font-medium text-gray-600 dark:text-gray-400">
        Link another topic
      </label>
      <input
        id={`${uid}-input`}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={showList ? `${uid}-opt-${Math.min(active, results.length - 1)}` : undefined}
        autoComplete="off"
        autoFocus={autoFocus}
        value={query}
        placeholder="Search topics to link"
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
          setActive(0);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className={INPUT_CLASS}
      />
      <ul
        id={listId}
        role="listbox"
        aria-label="Topics available to link"
        hidden={!showList}
        className="absolute z-20 mt-1 max-h-60 w-full list-none overflow-y-auto rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-1 shadow-lg"
      >
        {showList &&
          results.map((t, i) => (
            <li
              key={t._id}
              id={`${uid}-opt-${i}`}
              role="option"
              aria-selected={i === active}
              // mousedown (not click) so the input's blur does not close the list first
              onMouseDown={(e) => {
                e.preventDefault();
                pick(t._id!);
              }}
              className={`cursor-pointer rounded-md px-2 py-2 text-sm text-gray-800 dark:text-gray-200 ${
                i === active ? "bg-indigo-50 dark:bg-indigo-900/30" : "hover:bg-gray-100 dark:hover:bg-gray-700"
              }`}
            >
              {t.title}
            </li>
          ))}
      </ul>
    </div>
  );
}
