"use client";

import type { Topic, Subject } from "@/app/actions";
import { getBreadcrumb, getTopicSubject } from "@/lib/topics/tree";
import TopicCard from "./TopicCard";

interface CardGridProps {
  /** Topics to show, already filtered and sorted. */
  topics: Topic[];
  /** Every topic, for breadcrumbs, inherited subjects and child counts. */
  allTopics: Topic[];
  subjects: Subject[];
  selectedId: string | null;
  highlightedId: string | null;
  onSelect: (id: string) => void;
}

export default function CardGrid({ topics, allTopics, subjects, selectedId, highlightedId, onSelect }: CardGridProps) {
  return (
    <ul className="m-0 grid list-none grid-cols-[repeat(auto-fill,minmax(240px,1fr))] gap-4 p-0">
      {topics.map((topic) => {
        const subjectId = getTopicSubject(topic, allTopics);
        const parentPath = getBreadcrumb(topic.parentTopicId, allTopics).map((t) => t.title);
        return (
          <li key={topic._id} className="min-w-0">
            <TopicCard
              topic={topic}
              subject={subjects.find((s) => s._id === subjectId)}
              parentPath={parentPath}
              childCount={allTopics.filter((t) => t.parentTopicId === topic._id).length}
              selected={selectedId === topic._id}
              highlighted={highlightedId === topic._id}
              onSelect={onSelect}
            />
          </li>
        );
      })}
    </ul>
  );
}
