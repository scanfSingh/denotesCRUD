"use client";

import { useEffect, useId, useRef, type FormEvent } from "react";
import type { Topic, Subject } from "@/app/actions";
import RichTextEditor from "../../components/RichTextEditor";
import DownloadButton from "../../components/DownloadButton";
import ReportLink from "../../components/ReportLink";
import { sanitizeHtml } from "@/lib/security/sanitizeHtml";
import { getBreadcrumb, getTopicSubject } from "@/lib/topics/tree";
import { formatTopicDate } from "@/lib/topics/text";
import ParentTopicSelector from "./ParentTopicSelector";
import LinkedChips from "./LinkedChips";
import useIsDesktop from "./useIsDesktop";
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
  onLink: (id: string) => void;
  onUnlink: (id: string) => void;
  /** Info drawer state lives in the view (the drawer is rendered outside the form). */
  drawerOpen: boolean;
  drawerId: string;
  onToggleDrawer: () => void;
  /** Expand editor toggle (lg and up). Hidden when `onToggleNavHidden` is not passed. */
  navHidden?: boolean;
  onToggleNavHidden?: () => void;
}

const crumbButton = `rounded px-1 text-gray-600 dark:text-gray-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline ${FOCUS_RING}`;
const metaLabel = "text-xs font-medium text-gray-600 dark:text-gray-400";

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
  onLink,
  onUnlink,
  drawerOpen,
  drawerId,
  onToggleDrawer,
  navHidden = false,
  onToggleNavHidden,
}: EditorPaneProps) {
  const uid = useId();
  const titleId = `${uid}-title`;
  const subjectId = `${uid}-subject`;
  const parentId = `${uid}-parent`;
  const parentLabelId = `${uid}-parent-label`;
  const descLabelId = `${uid}-desc`;
  const isCreate = mode === "create";
  const isDesktop = useIsDesktop();
  const infoRef = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(drawerOpen);
  const lastEditorHtml = useRef<string | null>(null);

  // Return focus to the Info button when the drawer closes.
  useEffect(() => {
    if (wasOpen.current && !drawerOpen) infoRef.current?.focus();
    wasOpen.current = drawerOpen;
  }, [drawerOpen]);

  const ancestors = getBreadcrumb(formData.parentTopicId || undefined, topics);
  const effectiveSubjectId =
    formData.subjectId || (ancestors.length > 0 ? getTopicSubject(ancestors[ancestors.length - 1], topics) : undefined);
  const subject = subjects.find((s) => s._id === effectiveSubjectId);
  const lastUpdated = !isCreate ? formatTopicDate(topic?.updatedAt, { time: true }) : null;
  const iconBtn = `inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-3 text-sm font-medium md:min-h-9 ${FOCUS_RING}`;

  return (
    <form onSubmit={onSubmit} className="flex min-h-full flex-col">
      <div className="flex flex-wrap items-center gap-2 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2 md:px-8">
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
          <span
            role="status"
            className="rounded-md bg-amber-50 dark:bg-amber-900/30 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-200"
          >
            Unsaved changes
          </span>
        )}
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {!isCreate && (
            <button
              ref={infoRef}
              type="button"
              aria-expanded={drawerOpen}
              aria-controls={drawerId}
              onClick={onToggleDrawer}
              className={`${iconBtn} text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700`}
            >
              Info
            </button>
          )}
          {/* Exports the saved version, not unsaved edits. */}
          {!isCreate && topic && (
            <>
              <DownloadButton key={topic._id} url={`/api/export/topics/${topic._id}`} label="Download .md" shortLabel=".md" />
              <ReportLink href={`/reports/topic/${topic._id}`} shortLabel="PDF" />
            </>
          )}
          {onToggleNavHidden && isDesktop && (
            <button
              type="button"
              aria-pressed={navHidden}
              aria-label={navHidden ? "Show navigator" : "Expand editor"}
              onClick={onToggleNavHidden}
              className={`${iconBtn} text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700`}
            >
              <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4" />
              </svg>
            </button>
          )}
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

      <div className="mx-auto flex w-full max-w-[980px] flex-1 flex-col gap-3 px-4 py-4 md:px-8">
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
            className={`w-full min-h-11 rounded-lg border-0 bg-transparent px-0 text-2xl font-bold text-gray-900 dark:text-white placeholder:text-gray-400 dark:placeholder:text-gray-500 md:text-[30px] ${FOCUS_RING}`}
          />
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <div className="flex items-center gap-2">
            <label htmlFor={subjectId} className={metaLabel}>
              Subject
            </label>
            <select
              id={subjectId}
              value={formData.subjectId}
              onChange={(e) => onChange({ ...formData, subjectId: e.target.value })}
              className={`${INPUT_CLASS} !w-auto md:!min-h-8`}
            >
              <option value="">No Subject</option>
              {subjects.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.title}
                </option>
              ))}
            </select>
          </div>
          <div className="flex min-w-[200px] items-center gap-2">
            <span id={parentLabelId} className={metaLabel}>
              <label htmlFor={parentId}>Parent topic</label>
            </span>
            <div className="min-w-0 flex-1 sm:w-64 sm:flex-none">
              <ParentTopicSelector
                id={parentId}
                labelId={parentLabelId}
                topics={topics}
                selectedId={formData.parentTopicId}
                onChange={(pid) => onChange({ ...formData, parentTopicId: pid })}
                excludeId={topic?._id}
                compact
              />
            </div>
          </div>
          {!isCreate && topic && (
            <>
              <span aria-hidden="true" className="hidden h-5 w-px bg-gray-300 dark:bg-gray-600 md:block" />
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <span className={metaLabel}>Linked:</span>
                <LinkedChips topic={topic} topics={topics} onSelectTopic={onSelectTopic} onLink={onLink} onUnlink={onUnlink} />
              </div>
            </>
          )}
        </div>

        <div className="flex-1">
          <p id={descLabelId} className="sr-only">
            Description
          </p>
          <div
            role="group"
            aria-labelledby={descLabelId}
            className="[&_.ProseMirror]:min-h-[55dvh] [&_.ProseMirror]:text-base"
          >
            <RichTextEditor
              content={
                // The editor's own last output round-trips untouched (re-sanitising it would
                // reformat it and make the editor reset its content on every keystroke).
                formData.description === lastEditorHtml.current
                  ? formData.description
                  : sanitizeHtml(formData.description)
              }
              onChange={(html) => {
                lastEditorHtml.current = html;
                onChange({ ...formData, description: html });
              }}
              placeholder="Enter topic description..."
            />
          </div>
        </div>
      </div>

      {lastUpdated && (
        <footer className="border-t border-gray-200 dark:border-gray-700 px-4 py-2 md:px-8">
          <p className="mx-auto w-full max-w-[980px] text-xs text-gray-600 dark:text-gray-400">Last updated {lastUpdated}</p>
        </footer>
      )}
    </form>
  );
}
