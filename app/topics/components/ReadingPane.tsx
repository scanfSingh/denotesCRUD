"use client";

import { useEffect, useRef } from "react";
import type { Topic, Subject } from "@/app/actions";
import { formatTopicDate } from "@/lib/topics/text";
import { getBreadcrumb } from "@/lib/topics/tree";
import { BTN_PRIMARY, BTN_ICON, FOCUS_RING, SECTION_LABEL } from "./styles";

interface ReadingPaneProps {
  topic: Topic | null;
  topics: Topic[];
  subject?: Subject;
  onClose: () => void;
  onRequestEdit: (id: string) => void;
  /** Breadcrumb or linked chip: select that topic and scroll to it. */
  onSelectTopic: (id: string) => void;
}

export default function ReadingPane({ topic, topics, subject, onClose, onRequestEdit, onSelectTopic }: ReadingPaneProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const topicId = topic?._id;
  const mounted = useRef(false);

  // Move focus to the heading when a topic is opened by the user (not on first render).
  useEffect(() => {
    if (mounted.current && topicId) headingRef.current?.focus();
    mounted.current = true;
  }, [topicId]);

  useEffect(() => {
    if (!topicId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [topicId, onClose]);

  if (!topic) {
    return (
      <aside className="hidden xl:flex items-center justify-center border-l border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-6 text-center text-sm text-gray-600 dark:text-gray-400">
        Select a topic to read it here.
      </aside>
    );
  }

  const parents = getBreadcrumb(topic.parentTopicId, topics);
  const linked = topics.filter((t) => topic.linkedTopics?.includes(t._id!));
  const hasDescription = !!topic.description && topic.description !== "<p></p>";
  const date = formatTopicDate(topic.updatedAt ?? topic.createdAt);

  return (
    <section
      role="region"
      aria-label="Selected topic"
      className="fixed inset-x-0 bottom-0 z-40 max-h-[75dvh] overflow-y-auto rounded-t-2xl border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-4 shadow-2xl md:p-6 xl:static xl:z-auto xl:max-h-none xl:rounded-none xl:border-l xl:border-t-0 xl:shadow-none"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          {parents.length > 0 && (
            <nav aria-label="Parent topics" className="mb-1 flex flex-wrap items-center gap-1 text-xs text-gray-600 dark:text-gray-400">
              {parents.map((p, i) => (
                <span key={p._id} className="flex items-center gap-1">
                  {i > 0 && <span aria-hidden="true">/</span>}
                  <button
                    type="button"
                    onClick={() => onSelectTopic(p._id!)}
                    className={`min-h-11 rounded px-1 hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline md:min-h-0 ${FOCUS_RING}`}
                  >
                    {p.title}
                  </button>
                </span>
              ))}
            </nav>
          )}
          <h2 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-gray-900 dark:text-white focus:outline-none">
            {topic.title}
          </h2>
          {subject && (
            <p className="mt-1 inline-flex items-center gap-1.5 text-xs font-medium text-gray-700 dark:text-gray-300">
              <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ backgroundColor: subject.color || "#6366f1" }} />
              {subject.title}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" onClick={() => onRequestEdit(topic._id!)} className={BTN_PRIMARY}>
            Edit
          </button>
          <button type="button" aria-label="Close" onClick={onClose} className={BTN_ICON}>
            <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      </div>

      <div className="mt-4">
        {hasDescription ? (
          <div className="prose prose-sm dark:prose-invert max-w-none" dangerouslySetInnerHTML={{ __html: topic.description }} />
        ) : (
          <p className="text-sm italic text-gray-600 dark:text-gray-400">No description</p>
        )}
      </div>

      {linked.length > 0 && (
        <div className="mt-6 border-t border-gray-100 dark:border-gray-700 pt-4">
          <h3 className={`${SECTION_LABEL} mb-2`}>Linked Topics</h3>
          <div className="flex flex-wrap gap-2">
            {linked.map((l) => (
              <button
                key={l._id}
                type="button"
                onClick={() => onSelectTopic(l._id!)}
                className={`min-h-11 rounded-full bg-indigo-50 dark:bg-indigo-900/30 px-3 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 md:min-h-8 ${FOCUS_RING}`}
              >
                {l.title}
              </button>
            ))}
          </div>
        </div>
      )}

      {date && <p className="mt-4 text-xs text-gray-600 dark:text-gray-400">{date}</p>}
    </section>
  );
}
