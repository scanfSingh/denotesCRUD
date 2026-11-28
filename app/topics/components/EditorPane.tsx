"use client";

import { useId, type FormEvent } from "react";
import type { Topic, Subject } from "@/app/actions";
import RichTextEditor from "../../components/RichTextEditor";
import { getBreadcrumb, getTopicSubject } from "@/lib/topics/tree";
import { formatTopicDate } from "@/lib/topics/text";
import ParentTopicSelector from "./ParentTopicSelector";
import { BTN_PRIMARY, BTN_SECONDARY, FOCUS_RING, INPUT_CLASS } from "./styles";

export interface TopicFormData {
  title: string;
  description: string;
  parentTopicId: string;
  subjectId: string;
}

interface EditorPaneProps {
  mode: "create" | "edit";
  /** The saved topic when editing (source of "Last updated"). */
  topic: Topic | null;
  topics: Topic[];
  subjects: Subject[];
  formData: TopicFormData;
  onChange: (next: TopicFormData) => void;
  isDirty: boolean;
  onSubmit: (e: FormEvent) => void;
  /** Edit: reset to the saved topic. Create: close the form. */
  onDiscard: () => void;
  onSelectTopic: (id: string) => void;
  onSelectSubject: (id: string) => void;
}

const crumbButton = `rounded px-1 text-gray-600 dark:text-gray-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline ${FOCUS_RING}`;

export default function EditorPane({
  mode,
  topic,
  topics,
  subjects,
  formData,
  onChange,
  isDirty,
  onSubmit,
  onDiscard,
  onSelectTopic,
  onSelectSubject,
}: EditorPaneProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const subjectId = `${uid}-subject`;
  const parentId = `${uid}-parent`;
  const parentLabelId = `${uid}-parent-label`;
  const descLabelId = `${uid}-desc`;
  const isCreate = mode === "create";

  const ancestors = getBreadcrumb(formData.parentTopicId || undefined, topics);
  const effectiveSubjectId =
    formData.subjectId || (ancestors.length > 0 ? getTopicSubject(ancestors[ancestors.length - 1], topics) : undefined);
  const subject = subjects.find((s) => s._id === effectiveSubjectId);
  const lastUpdated = !isCreate ? formatTopicDate(topic?.updatedAt, { time: true }) : null;

  return (
    <form onSubmit={onSubmit} className="flex min-h-full flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <nav aria-label="Breadcrumb" className="min-w-0 flex-1">
          <ol className="m-0 flex list-none flex-wrap items-center gap-1 p-0 text-sm text-gray-600 dark:text-gray-400">
            {subject && (
              <li className="flex items-center gap-1">
                <button type="button" onClick={() => onSelectSubject(subject._id!)} className={crumbButton}>
                  {subject.title}
                </button>
                <span aria-hidden="true">›</span>
              </li>
            )}
            {ancestors.map((a) => (
              <li key={a._id} className="flex items-center gap-1">
                <button type="button" onClick={() => onSelectTopic(a._id!)} className={crumbButton}>
                  {a.title}
                </button>
                <span aria-hidden="true">›</span>
              </li>
            ))}
            <li aria-current="page" className="px-1 font-medium text-gray-900 dark:text-white">
              {isCreate ? "New topic" : formData.title || topic?.title}
            </li>
          </ol>
        </nav>
        {isDirty && (
          <span role="status" className="text-xs font-medium text-amber-700 dark:text-amber-300">
            Unsaved changes
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
        <div className="flex flex-col gap-3 border-b border-gray-100 dark:border-gray-700 p-4 md:px-6">
          <h2 className={isCreate ? "text-sm font-semibold text-gray-600 dark:text-gray-400" : "sr-only"}>
            {isCreate ? "New topic" : "Edit topic"}
          </h2>
          <div>
            <label htmlFor={titleId} className="sr-only">
              Title
            </label>
            <input
              id={titleId}
              type="text"
              value={formData.title}
              onChange={(e) => onChange({ ...formData, title: e.target.value })}
              placeholder="Topic title"
              required
              autoFocus={isCreate}
              className={`w-full min-h-11 rounded-lg border-0 bg-transparent px-0 text-2xl font-bold text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 md:text-[28px] ${FOCUS_RING}`}
            />
          </div>
          <div className="flex flex-wrap gap-3">
            <div className="flex min-w-[180px] flex-1 flex-col gap-1 sm:max-w-xs">
              <label htmlFor={subjectId} className="text-xs font-medium text-gray-600 dark:text-gray-400">
                Subject
              </label>
              <select
                id={subjectId}
                value={formData.subjectId}
                onChange={(e) => onChange({ ...formData, subjectId: e.target.value })}
                className={INPUT_CLASS}
              >
                <option value="">No Subject</option>
                {subjects.map((s) => (
                  <option key={s._id} value={s._id}>
                    {s.title}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex min-w-[220px] flex-1 flex-col gap-1 sm:max-w-sm">
              <span id={parentLabelId} className="text-xs font-medium text-gray-600 dark:text-gray-400">
                <label htmlFor={parentId}>Parent topic</label>
              </span>
              <ParentTopicSelector
                id={parentId}
                labelId={parentLabelId}
                topics={topics}
                selectedId={formData.parentTopicId}
                onChange={(pid) => onChange({ ...formData, parentTopicId: pid })}
                excludeId={topic?._id}
              />
            </div>
          </div>
        </div>

        <div className="flex-1 p-4 md:px-6">
          <p id={descLabelId} className="mb-2 text-xs font-medium text-gray-600 dark:text-gray-400">
            Description
          </p>
          <div role="group" aria-labelledby={descLabelId}>
            <RichTextEditor
              content={formData.description}
              onChange={(html) => onChange({ ...formData, description: html })}
              placeholder="Enter topic description..."
            />
          </div>
        </div>

        <div className="sticky bottom-0 flex flex-wrap items-center gap-2 rounded-b-xl border-t border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 px-4 py-3 md:px-6">
          {lastUpdated && (
            <span className="text-xs text-gray-600 dark:text-gray-400">Last updated {lastUpdated}</span>
          )}
          <div className="ml-auto flex gap-2">
            {isCreate ? (
              <button type="button" onClick={onDiscard} className={BTN_SECONDARY}>
                Cancel
              </button>
            ) : (
              <button type="button" onClick={onDiscard} disabled={!isDirty} className={BTN_SECONDARY}>
                Discard
              </button>
            )}
            <button type="submit" className={BTN_PRIMARY}>
              {isCreate ? "Create topic" : "Save changes"}
            </button>
          </div>
        </div>
      </div>
    </form>
  );
}
