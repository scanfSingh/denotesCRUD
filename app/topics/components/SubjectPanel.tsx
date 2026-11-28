"use client";

import type { Topic, Subject } from "@/app/actions";
import { formatTopicDate } from "@/lib/topics/text";
import { BTN_ICON, BTN_PRIMARY, CARD, FOCUS_RING, SECTION_LABEL } from "./styles";

interface SubjectPanelProps {
  subject: Subject;
  topics: Topic[];
  onEdit: () => void;
  onDelete: () => void;
  onSelectTopic: (id: string) => void;
  onAddTopic: () => void;
}

export default function SubjectPanel({ subject, topics, onEdit, onDelete, onSelectTopic, onAddTopic }: SubjectPanelProps) {
  const subjectTopics = topics.filter((t) => t.subjectId === subject._id);
  const created = formatTopicDate(subject.createdAt);
  const color = subject.color || "#6366f1";

  return (
    <section aria-label="Subject details" className={`${CARD} overflow-hidden`}>
      <div className="border-b border-gray-200 dark:border-gray-700 p-4 md:p-6" style={{ background: `linear-gradient(135deg, ${color}15 0%, ${color}05 100%)` }}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-4">
            <div aria-hidden="true" className="h-12 w-12 shrink-0 rounded-xl" style={{ backgroundColor: color }} />
            <div>
              <h2 className="text-2xl font-bold text-gray-900 dark:text-white">{subject.title}</h2>
              {created && <p className="text-sm text-gray-600 dark:text-gray-400">Created {created}</p>}
            </div>
          </div>
          <div className="flex gap-1">
            <button type="button" onClick={onEdit} title="Edit" aria-label="Edit subject" className={BTN_ICON}>
              <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
              </svg>
            </button>
            <button
              type="button"
              onClick={onDelete}
              title="Delete"
              aria-label="Delete subject"
              className={`${BTN_ICON} hover:text-red-600 dark:hover:text-red-400`}
            >
              <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      <div className="p-4 md:p-6">
        <div className="mb-6">
          <h3 className={`${SECTION_LABEL} mb-2`}>Description</h3>
          {subject.description ? (
            <p className="rounded-xl bg-gray-50 dark:bg-gray-700/50 p-4 text-gray-800 dark:text-gray-200">{subject.description}</p>
          ) : (
            <p className="rounded-xl bg-gray-50 dark:bg-gray-700/50 p-4 italic text-gray-600 dark:text-gray-400">No description provided.</p>
          )}
        </div>

        <div>
          <h3 className={`${SECTION_LABEL} mb-2`}>Topics in this Subject</h3>
          {subjectTopics.length === 0 ? (
            <div className="rounded-xl bg-gray-50 dark:bg-gray-700/50 py-8 text-center">
              <p className="mb-4 text-gray-600 dark:text-gray-400">No topics in this subject yet</p>
              <button type="button" onClick={onAddTopic} className={BTN_PRIMARY}>
                Add Topic
              </button>
            </div>
          ) : (
            <ul className="m-0 grid list-none grid-cols-1 gap-2 p-0 md:grid-cols-2">
              {subjectTopics.map((topic) => (
                <li key={topic._id}>
                  <button
                    type="button"
                    onClick={() => onSelectTopic(topic._id!)}
                    className={`flex min-h-11 w-full items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-600 bg-gray-50 dark:bg-gray-700/50 p-3 text-left hover:border-indigo-300 dark:hover:border-indigo-600 ${FOCUS_RING}`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-gray-900 dark:text-white">{topic.title}</span>
                      {topic.parentTopicId && <span className="block text-xs text-gray-600 dark:text-gray-400">Sub-topic</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </section>
  );
}
