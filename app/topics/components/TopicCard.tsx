"use client";

import type { Topic, Subject } from "@/app/actions";
import { htmlToExcerpt } from "@/lib/topics/text";
import { FOCUS_RING } from "./styles";

interface TopicCardProps {
  topic: Topic;
  subject?: Subject;
  /** Titles of the ancestors, root first. */
  parentPath: string[];
  childCount: number;
  selected: boolean;
  highlighted: boolean;
  onSelect: (id: string) => void;
}

export default function TopicCard({ topic, subject, parentPath, childCount, selected, highlighted, onSelect }: TopicCardProps) {
  const excerpt = htmlToExcerpt(topic.description, 160);
  const links = topic.linkedTopics?.length ?? 0;

  return (
    <button
      type="button"
      data-topic-id={topic._id}
      aria-pressed={selected}
      onClick={() => onSelect(topic._id!)}
      className={`flex h-full w-full min-h-11 flex-col gap-2 rounded-xl border p-4 text-left transition-colors ${FOCUS_RING} ${
        highlighted
          ? "border-indigo-500 ring-2 ring-indigo-500 bg-white dark:bg-gray-800"
          : selected
          ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-900/30"
          : "border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 hover:border-indigo-300 dark:hover:border-indigo-600"
      }`}
    >
      {parentPath.length > 0 && (
        <span className="truncate text-xs text-gray-600 dark:text-gray-400">{parentPath.join(" / ")}</span>
      )}
      {subject && (
        <span className="inline-flex items-center gap-1.5 self-start rounded-md bg-gray-100 dark:bg-gray-700 px-2 py-0.5 text-xs font-medium text-gray-800 dark:text-gray-200">
          <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ backgroundColor: subject.color || "#6366f1" }} />
          {subject.title}
        </span>
      )}
      <h3 className="line-clamp-2 text-base font-semibold text-gray-900 dark:text-white">{topic.title}</h3>
      {excerpt ? (
        <span className="line-clamp-2 text-sm text-gray-700 dark:text-gray-300">{excerpt}</span>
      ) : (
        <span className="text-sm italic text-gray-600 dark:text-gray-400">No description</span>
      )}
      <span className="mt-auto pt-1 text-xs text-gray-600 dark:text-gray-400">
        {`${links} ${links === 1 ? "link" : "links"} · ${childCount} sub-${childCount === 1 ? "topic" : "topics"}`}
      </span>
    </button>
  );
}
