"use client";

import { useId, useState, type KeyboardEvent } from "react";
import type { Topic, Subject } from "@/app/actions";
import { getTopicSubject } from "@/lib/topics/tree";
import { formatTopicDate } from "@/lib/topics/text";
import { BTN_SECONDARY, CARD, FOCUS_RING, INPUT_CLASS } from "./styles";

interface ContextColumnProps {
  topic: Topic;
  topics: Topic[];
  subjects: Subject[];
  onSelectTopic: (id: string) => void;
  onLink: (id: string) => void;
  onUnlink: (id: string) => void;
  onAddSubTopic: () => void;
  onDelete: () => void;
}

function Dot({ color }: { color?: string }) {
  return (
    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-sm bg-gray-400 dark:bg-gray-500" style={color ? { backgroundColor: color } : undefined} />
  );
}

interface LinkTopicSearchProps {
  candidates: Topic[];
  onPick: (id: string) => void;
}

/** Combobox + listbox over the topics that can still be linked. */
export function LinkTopicSearch({ candidates, onPick }: LinkTopicSearchProps) {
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
    } else if (e.key === "Enter" && showList) {
      e.preventDefault();
      pick(results[Math.min(active, results.length - 1)]._id!);
    } else if (e.key === "Escape") {
      setOpen(false);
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

export default function ContextColumn({
  topic,
  topics,
  subjects,
  onSelectTopic,
  onLink,
  onUnlink,
  onAddSubTopic,
  onDelete,
}: ContextColumnProps) {
  const linked = (topic.linkedTopics ?? [])
    .map((id) => topics.find((t) => t._id === id))
    .filter((t): t is Topic => !!t);
  const candidates = topics.filter((t) => t._id !== topic._id && !topic.linkedTopics?.includes(t._id!));
  const subTopics = topics.filter((t) => t.parentTopicId === topic._id);
  const colorOf = (t: Topic) => subjects.find((s) => s._id === getTopicSubject(t, topics))?.color;
  const created = formatTopicDate(topic.createdAt);
  const updated = formatTopicDate(topic.updatedAt);

  const rowClass = `flex items-center gap-2 rounded-lg bg-gray-50 dark:bg-gray-900/40 px-2.5 py-1`;
  const linkButton = `min-h-11 md:min-h-8 flex-1 truncate text-left text-sm text-gray-900 dark:text-white hover:text-indigo-700 dark:hover:text-indigo-300 ${FOCUS_RING}`;

  return (
    <div className="flex flex-col gap-4">
      <section className={`${CARD} flex flex-col gap-2.5 p-4`}>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
          Linked topics <span className="font-medium text-gray-600 dark:text-gray-400">· {linked.length}</span>
        </h2>
        {linked.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {linked.map((t) => (
              <li key={t._id} className={rowClass}>
                <Dot color={colorOf(t)} />
                <button type="button" onClick={() => onSelectTopic(t._id!)} className={linkButton}>
                  {t.title}
                </button>
                <button
                  type="button"
                  aria-label={`Unlink ${t.title}`}
                  title="Unlink"
                  onClick={() => onUnlink(t._id!)}
                  className={`flex min-h-11 min-w-11 items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400 md:min-h-8 md:min-w-8 ${FOCUS_RING}`}
                >
                  <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm italic text-gray-600 dark:text-gray-400">No linked topics.</p>
        )}
        <LinkTopicSearch candidates={candidates} onPick={onLink} />
      </section>

      <section className={`${CARD} flex flex-col gap-2.5 p-4`}>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">
          Sub-topics <span className="font-medium text-gray-600 dark:text-gray-400">· {subTopics.length}</span>
        </h2>
        {subTopics.length > 0 && (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {subTopics.map((t) => (
              <li key={t._id} className={rowClass}>
                <Dot color={colorOf(t)} />
                <button type="button" onClick={() => onSelectTopic(t._id!)} className={linkButton}>
                  {t.title}
                </button>
              </li>
            ))}
          </ul>
        )}
        <button type="button" onClick={onAddSubTopic} className={BTN_SECONDARY}>
          Add sub-topic
        </button>
      </section>

      <section className={`${CARD} flex flex-col gap-2.5 p-4`}>
        <h2 className="text-sm font-semibold text-gray-900 dark:text-white">Details</h2>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-gray-600 dark:text-gray-400">Created</dt>
          <dd className="m-0 text-right text-gray-900 dark:text-white">{created ?? "Unknown"}</dd>
          <dt className="text-gray-600 dark:text-gray-400">Updated</dt>
          <dd className="m-0 text-right text-gray-900 dark:text-white">{updated ?? "Unknown"}</dd>
        </dl>
        <button
          type="button"
          onClick={onDelete}
          className={`inline-flex min-h-11 md:min-h-9 items-center justify-center rounded-lg border border-red-200 dark:border-red-800 px-3 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 ${FOCUS_RING}`}
        >
          Delete topic
        </button>
      </section>
    </div>
  );
}
