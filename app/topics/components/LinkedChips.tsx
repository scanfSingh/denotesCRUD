"use client";

import { useId, useRef, useState } from "react";
import type { Topic } from "@/app/actions";
import LinkTopicSearch from "./LinkTopicSearch";
import { FOCUS_RING } from "./styles";

interface LinkedChipsProps {
  topic: Topic;
  topics: Topic[];
  onSelectTopic: (id: string) => void;
  onLink: (id: string) => void;
  onUnlink: (id: string) => void;
}

/** Inline row of linked-topic chips (open + unlink) with a "+ Link" disclosure. */
export default function LinkedChips({ topic, topics, onSelectTopic, onLink, onUnlink }: LinkedChipsProps) {
  const uid = useId();
  const searchId = `${uid}-search`;
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const linked = (topic.linkedTopics ?? [])
    .map((id) => topics.find((t) => t._id === id))
    .filter((t): t is Topic => !!t);
  const candidates = topics.filter((t) => t._id !== topic._id && !topic.linkedTopics?.includes(t._id!));

  const closeSearch = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  return (
    <div className="relative flex min-w-0 flex-wrap items-center gap-1.5">
      {linked.map((t) => (
        <span
          key={t._id}
          className="inline-flex max-w-full items-center rounded-full bg-indigo-50 dark:bg-indigo-900/30 text-xs font-medium text-indigo-700 dark:text-indigo-300"
        >
          <button
            type="button"
            onClick={() => onSelectTopic(t._id!)}
            className={`min-h-11 max-w-[14rem] truncate rounded-l-full pl-3 pr-1 hover:underline md:min-h-8 ${FOCUS_RING}`}
          >
            {t.title}
          </button>
          <button
            type="button"
            aria-label={`Unlink ${t.title}`}
            title="Unlink"
            onClick={() => onUnlink(t._id!)}
            className={`flex min-h-11 min-w-11 items-center justify-center rounded-r-full hover:bg-red-50 dark:hover:bg-red-900/30 hover:text-red-600 dark:hover:text-red-400 md:min-h-8 md:min-w-8 ${FOCUS_RING}`}
          >
            <svg aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </span>
      ))}
      <button
        ref={triggerRef}
        type="button"
        aria-expanded={open}
        aria-controls={searchId}
        onClick={() => setOpen((o) => !o)}
        className={`min-h-11 rounded-full border border-dashed border-gray-300 dark:border-gray-600 px-3 text-xs font-medium text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700 md:min-h-8 ${FOCUS_RING}`}
      >
        + Link
      </button>
      <div
        id={searchId}
        hidden={!open}
        className="absolute left-0 top-full z-20 mt-1 w-72 max-w-full rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 shadow-lg"
      >
        {open && (
          <LinkTopicSearch
            candidates={candidates}
            autoFocus
            onClose={closeSearch}
            onPick={(id) => {
              onLink(id);
              closeSearch();
            }}
          />
        )}
      </div>
    </div>
  );
}
