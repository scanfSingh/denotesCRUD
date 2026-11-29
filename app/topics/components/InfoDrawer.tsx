"use client";

import { useEffect, useRef } from "react";
import type { Topic, Subject } from "@/app/actions";
import { getTopicSubject } from "@/lib/topics/tree";
import { formatTopicDate } from "@/lib/topics/text";
import { BTN_SECONDARY, FOCUS_RING } from "./styles";

interface InfoDrawerProps {
  id: string;
  open: boolean;
  onClose: () => void;
  topic: Topic;
  topics: Topic[];
  subjects: Subject[];
  onSelectTopic: (id: string) => void;
  onAddSubTopic: () => void;
  onDelete: () => void;
  /** Names of the friends this topic has been shared with (read-only indicator). */
  sharedWith?: string[];
}

function Dot({ color }: { color?: string }) {
  return (
    <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-sm bg-gray-400 dark:bg-gray-500" style={color ? { backgroundColor: color } : undefined} />
  );
}

/** Sub-topics, dates and Delete for the open topic. Always rendered; `hidden` while closed. */
export default function InfoDrawer({
  id,
  open,
  onClose,
  topic,
  topics,
  subjects,
  onSelectTopic,
  onAddSubTopic,
  onDelete,
  sharedWith,
}: InfoDrawerProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const subTopics = topics.filter((t) => t.parentTopicId === topic._id);
  const colorOf = (t: Topic) => subjects.find((s) => s._id === getTopicSubject(t, topics))?.color;
  const created = formatTopicDate(topic.createdAt);
  const updated = formatTopicDate(topic.updatedAt);

  // Focus the heading when opened; Escape anywhere closes it.
  useEffect(() => {
    if (!open) return;
    headingRef.current?.focus();
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const rowClass = "flex items-center gap-2 rounded-lg bg-gray-50 dark:bg-gray-900/40 px-2.5 py-1";
  const linkButton = `min-h-11 md:min-h-8 flex-1 truncate text-left text-sm text-gray-900 dark:text-white hover:text-indigo-700 dark:hover:text-indigo-300 ${FOCUS_RING}`;

  return (
    <aside
      id={id}
      hidden={!open}
      aria-label="Topic info"
      className="z-30 flex w-full flex-col gap-4 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 shadow-lg lg:absolute lg:right-0 lg:top-0 lg:w-80 lg:rounded-bl-xl lg:border-b lg:border-l"
    >
      <div className="flex items-center justify-between gap-2">
        <h2 ref={headingRef} tabIndex={-1} className="text-sm font-semibold text-gray-900 dark:text-white focus:outline-none">
          Topic info
        </h2>
        <button type="button" onClick={onClose} className={`${BTN_SECONDARY}`}>
          Close
        </button>
      </div>

      <section className="flex flex-col gap-2.5" aria-labelledby={`${id}-sub`}>
        <h3 id={`${id}-sub`} className="text-sm font-semibold text-gray-900 dark:text-white">
          Sub-topics <span className="font-medium text-gray-600 dark:text-gray-400">· {subTopics.length}</span>
        </h3>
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

      <section className="flex flex-col gap-2.5" aria-labelledby={`${id}-details`}>
        <h3 id={`${id}-details`} className="text-sm font-semibold text-gray-900 dark:text-white">
          Details
        </h3>
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
          <dt className="text-gray-600 dark:text-gray-400">Created</dt>
          <dd className="m-0 text-right text-gray-900 dark:text-white">{created ?? "Unknown"}</dd>
          <dt className="text-gray-600 dark:text-gray-400">Updated</dt>
          <dd className="m-0 text-right text-gray-900 dark:text-white">{updated ?? "Unknown"}</dd>
        </dl>
        {sharedWith && sharedWith.length > 0 && (
          <p className="m-0 text-sm text-gray-700 dark:text-gray-300">{`Shared with ${sharedWith.join(", ")}`}</p>
        )}
        <button
          type="button"
          onClick={onDelete}
          className={`inline-flex min-h-11 md:min-h-9 items-center justify-center rounded-lg border border-red-200 dark:border-red-800 px-3 text-sm font-medium text-red-600 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-900/30 ${FOCUS_RING}`}
        >
          Delete topic
        </button>
      </section>
    </aside>
  );
}
