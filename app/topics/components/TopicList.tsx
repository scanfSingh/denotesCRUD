"use client";

import type { Topic, Subject } from "@/app/actions";
import { buildTopicMeta } from "@/lib/topics/meta";
import { getTopicSubject } from "@/lib/topics/tree";
import { FOCUS_RING } from "./styles";

interface TopicListProps {
  /** Topics to show, already filtered and sorted. */
  topics: Topic[];
  /** Every topic, for parents, inherited subjects and child counts. */
  allTopics: Topic[];
  subjects: Subject[];
  selectedId: string | null;
  highlightedId: string | null;
  onSelect: (id: string) => void;
}

export default function TopicList({ topics, allTopics, subjects, selectedId, highlightedId, onSelect }: TopicListProps) {
  return (
    <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
      {topics.map((topic) => {
        const selected = selectedId === topic._id;
        const highlighted = highlightedId === topic._id;
        const subject = subjects.find((s) => s._id === getTopicSubject(topic, allTopics));
        const meta = buildTopicMeta(topic, allTopics, subjects);
        return (
          <li key={topic._id}>
            <button
              type="button"
              data-topic-id={topic._id}
              aria-current={selected ? "true" : undefined}
              onClick={() => onSelect(topic._id!)}
              className={`flex w-full min-h-11 items-start gap-2 border-l-[3px] px-3 py-2 text-left transition-colors md:min-h-0 ${FOCUS_RING} ${
                highlighted
                  ? "border-indigo-500 ring-2 ring-indigo-500 bg-white dark:bg-gray-800"
                  : selected
                  ? "border-indigo-600 dark:border-indigo-400 bg-indigo-50 dark:bg-indigo-900/30"
                  : "border-transparent hover:bg-gray-50 dark:hover:bg-gray-700/50"
              }`}
            >
              <span
                aria-hidden="true"
                className="mt-1.5 h-2 w-2 shrink-0 rounded-sm bg-gray-400 dark:bg-gray-500"
                style={subject?.color ? { backgroundColor: subject.color } : undefined}
              />
              <span className="min-w-0 flex-1">
                <span
                  className={`block truncate text-sm text-gray-900 dark:text-white ${selected ? "font-bold" : "font-medium"}`}
                >
                  {topic.title}
                </span>
                {meta && <span className="block truncate text-xs text-gray-600 dark:text-gray-400">{meta}</span>}
              </span>
            </button>
          </li>
        );
      })}
    </ul>
  );
}
