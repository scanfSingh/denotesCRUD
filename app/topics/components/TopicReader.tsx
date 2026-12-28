"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import type { Topic, Subject } from "@/app/actions";
import { formatTopicDate } from "@/lib/topics/text";
import { getBreadcrumb } from "@/lib/topics/tree";
import SafeHtml from "@/app/components/SafeHtml";
import DownloadButton from "@/app/components/DownloadButton";
import ReportLink from "@/app/components/ReportLink";
import { sanitizeHtml } from "@/lib/security/sanitizeHtml";
import useIsDesktop from "./useIsDesktop";
import { BTN_ICON, BTN_PRIMARY, FOCUS_RING, SECTION_LABEL } from "./styles";

interface TopicReaderProps {
  topic: Topic | null;
  topics: Topic[];
  subject?: Subject;
  prevId: string | null;
  nextId: string | null;
  onPrev: () => void;
  onNext: () => void;
  /** Phone dialog only: Back and Escape. */
  onClose: () => void;
  onRequestEdit: (id: string) => void;
  /** Breadcrumb or linked chip: select that topic and scroll to it. */
  onSelectTopic: (id: string) => void;
  onSelectSubject?: (id: string) => void;
}

const CHIP = `min-h-11 shrink-0 rounded-full bg-indigo-50 dark:bg-indigo-900/30 px-3 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 md:min-h-8 ${FOCUS_RING}`;
const CRUMB = `min-h-11 rounded px-1 hover:text-indigo-700 dark:hover:text-indigo-300 hover:underline md:min-h-0 ${FOCUS_RING}`;

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={dir === "left" ? "M15 19l-7-7 7-7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}

function Breadcrumb({
  topic,
  topics,
  subject,
  onSelectTopic,
  onSelectSubject,
}: Pick<TopicReaderProps, "topics" | "subject" | "onSelectTopic" | "onSelectSubject"> & { topic: Topic }) {
  const parents = getBreadcrumb(topic.parentTopicId, topics);
  if (!subject && parents.length === 0) return null;
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1 text-xs text-gray-600 dark:text-gray-400">
      {subject &&
        (onSelectSubject ? (
          <button type="button" onClick={() => onSelectSubject(subject._id!)} className={`${CRUMB} inline-flex items-center gap-1.5`}>
            <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ backgroundColor: subject.color || "#6366f1" }} />
            {subject.title}
          </button>
        ) : (
          <span className="inline-flex items-center gap-1.5 px-1">
            <span aria-hidden="true" className="h-2 w-2 rounded-sm" style={{ backgroundColor: subject.color || "#6366f1" }} />
            {subject.title}
          </span>
        ))}
      {parents.length > 0 && (
        <nav aria-label="Parent topics" className="flex min-w-0 flex-wrap items-center gap-1">
          {parents.map((p, i) => (
            <span key={p._id} className="flex items-center gap-1">
              {(i > 0 || subject) && <span aria-hidden="true">/</span>}
              <button type="button" onClick={() => onSelectTopic(p._id!)} className={CRUMB}>
                {p.title}
              </button>
            </span>
          ))}
        </nav>
      )}
    </div>
  );
}

function DatesLine({ topic }: { topic: Topic }) {
  const updated = formatTopicDate(topic.updatedAt);
  const created = formatTopicDate(topic.createdAt);
  const parts = [updated && `Updated ${updated}`, created && `Created ${created}`].filter(Boolean);
  if (parts.length === 0) return null;
  return <p className="mt-1 text-xs text-gray-600 dark:text-gray-400">{parts.join(" · ")}</p>;
}

function Description({ topic }: { topic: Topic }) {
  const clean = sanitizeHtml(topic.description).trim();
  const hasDescription = clean !== "" && clean !== "<p></p>";
  return hasDescription ? (
    <SafeHtml
      className="prose dark:prose-invert mt-5 max-w-none text-[17px]! leading-[1.8]!"
      html={clean}
    />
  ) : (
    <p className="mt-5 text-sm italic text-gray-600 dark:text-gray-400">No description</p>
  );
}

function PrevNext({
  prevId,
  nextId,
  onPrev,
  onNext,
}: Pick<TopicReaderProps, "prevId" | "nextId" | "onPrev" | "onNext">) {
  return (
    <>
      <button type="button" aria-label="Previous topic" disabled={!prevId} onClick={onPrev} className={BTN_ICON}>
        <Chevron dir="left" />
      </button>
      <button type="button" aria-label="Next topic" disabled={!nextId} onClick={onNext} className={BTN_ICON}>
        <Chevron dir="right" />
      </button>
    </>
  );
}

function DesktopReader(props: TopicReaderProps) {
  const { topic, topics, subject, prevId, nextId, onPrev, onNext, onRequestEdit, onSelectTopic, onSelectSubject } = props;
  if (!topic) {
    return (
      <div className="flex h-full items-center justify-center bg-white dark:bg-gray-900 p-6 text-center">
        <p role="status" className="text-sm text-gray-600 dark:text-gray-400">
          Select a topic to read it here.
        </p>
      </div>
    );
  }
  const linked = topics.filter((t) => topic.linkedTopics?.includes(t._id!));

  return (
    <section
      role="region"
      aria-label="Selected topic"
      className="min-h-0 min-w-0 overflow-y-auto bg-white dark:bg-gray-900 lg:h-full"
    >
      <div className="sticky top-0 z-10 flex flex-wrap items-center gap-2 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2 md:px-8">
        <div className="min-w-0 flex-1">
          <Breadcrumb topic={topic} topics={topics} subject={subject} onSelectTopic={onSelectTopic} onSelectSubject={onSelectSubject} />
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <PrevNext prevId={prevId} nextId={nextId} onPrev={onPrev} onNext={onNext} />
          <DownloadButton key={topic._id} url={`/api/export/topics/${topic._id}`} label="Download .md" shortLabel=".md" />
          <ReportLink href={`/reports/topic/${topic._id}`} shortLabel="PDF" />
          <button type="button" onClick={() => onRequestEdit(topic._id!)} className={BTN_PRIMARY}>
            Edit
          </button>
        </div>
      </div>
      <article className="mx-auto w-full max-w-[860px] px-4 py-6 md:px-8 md:py-8">
        <h2 tabIndex={-1} className="text-3xl font-bold text-gray-900 dark:text-white focus:outline-none">
          {topic.title}
        </h2>
        <DatesLine topic={topic} />
        <Description topic={topic} />
        {linked.length > 0 && (
          <section aria-labelledby={`linked-${topic._id}`} className="mt-8 border-t border-gray-100 dark:border-gray-700 pt-4">
            <h3 id={`linked-${topic._id}`} className={`${SECTION_LABEL} mb-2`}>
              Linked topics
            </h3>
            <div className="flex flex-wrap gap-2">
              {linked.map((l) => (
                <button key={l._id} type="button" onClick={() => onSelectTopic(l._id!)} className={CHIP}>
                  {l.title}
                </button>
              ))}
            </div>
          </section>
        )}
      </article>
    </section>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function DialogReader(props: TopicReaderProps) {
  const { topic, topics, subject, prevId, nextId, onPrev, onNext, onClose, onRequestEdit, onSelectTopic, onSelectSubject } = props;
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const topicId = topic?._id;
  const open = !!topic;

  // Lock body scroll while open.
  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  // Escape closes.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  // Move focus to the heading on open and when the topic changes (but not away from Previous/Next).
  useEffect(() => {
    if (!topicId) return;
    const active = document.activeElement as HTMLElement | null;
    if (active?.closest("[data-reader-nav]")) return;
    headingRef.current?.focus();
  }, [topicId]);

  if (!topic) return null;
  const linked = topics.filter((t) => topic.linkedTopics?.includes(t._id!));

  const trapTab = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const items = Array.from(dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? []);
    if (items.length === 0) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === dialogRef.current || active === headingRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  return (
    <div
      ref={dialogRef}
      role="dialog"
      aria-modal="true"
      aria-label="Topic reader"
      onKeyDown={trapTab}
      className="fixed inset-0 z-[60] flex flex-col bg-white dark:bg-gray-900"
    >
      <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-700 px-2 py-1">
        <button type="button" aria-label="Back to topics" onClick={onClose} className={BTN_ICON}>
          <Chevron dir="left" />
        </button>
        <div className="min-w-0 flex-1 truncate">
          <Breadcrumb topic={topic} topics={topics} subject={subject} onSelectTopic={onSelectTopic} onSelectSubject={onSelectSubject} />
        </div>
        <DownloadButton key={topic._id} url={`/api/export/topics/${topic._id}`} label="Download .md" shortLabel=".md" />
        <ReportLink href={`/reports/topic/${topic._id}`} shortLabel="PDF" />
        <button type="button" onClick={() => onRequestEdit(topic._id!)} className={BTN_PRIMARY}>
          Edit
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <article className="mx-auto w-full max-w-[860px] px-4 py-5">
          <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-bold text-gray-900 dark:text-white focus:outline-none">
            {topic.title}
          </h2>
          <DatesLine topic={topic} />
          <Description topic={topic} />
        </article>
      </div>

      <div data-reader-nav className="flex items-center gap-1 border-t border-gray-200 dark:border-gray-700 px-2 py-1">
        <button type="button" aria-label="Previous topic" disabled={!prevId} onClick={onPrev} className={BTN_ICON}>
          <Chevron dir="left" />
        </button>
        <div className="flex min-w-0 flex-1 items-center gap-2 overflow-x-auto">
          {linked.map((l) => (
            <button key={l._id} type="button" onClick={() => onSelectTopic(l._id!)} className={CHIP}>
              {l.title}
            </button>
          ))}
        </div>
        <button type="button" aria-label="Next topic" disabled={!nextId} onClick={onNext} className={BTN_ICON}>
          <Chevron dir="right" />
        </button>
      </div>
    </div>
  );
}

export default function TopicReader(props: TopicReaderProps) {
  const isDesktop = useIsDesktop();
  return isDesktop ? <DesktopReader {...props} /> : <DialogReader {...props} />;
}
