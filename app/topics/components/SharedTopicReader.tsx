"use client";

import { useEffect, useRef, type KeyboardEvent } from "react";
import type { SharedTopicItem } from "@/lib/topics/shared";
import { formatTopicDate } from "@/lib/topics/text";
import SafeHtml from "@/app/components/SafeHtml";
import { sanitizeHtml } from "@/lib/security/sanitizeHtml";
import useIsDesktop from "./useIsDesktop";
import { BTN_ICON, FOCUS_RING, SECTION_LABEL } from "./styles";

/**
 * Read-only reader for a topic shared with the user. It deliberately has no edit, delete, link,
 * sub-topic or share props: a shared topic can never be mutated from here.
 */
interface SharedTopicReaderProps {
  topic: SharedTopicItem | null;
  /** The shared list; linked chips only point at topics in it. */
  sharedTopics: SharedTopicItem[];
  prevId: string | null;
  nextId: string | null;
  onPrev: () => void;
  onNext: () => void;
  /** Phone dialog only: Back and Escape. */
  onClose: () => void;
  onSelectTopic: (id: string) => void;
}

const CHIP = `min-h-11 shrink-0 rounded-full bg-indigo-50 dark:bg-indigo-900/30 px-3 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 md:min-h-8 ${FOCUS_RING}`;

function Chevron({ dir }: { dir: "left" | "right" }) {
  return (
    <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d={dir === "left" ? "M15 19l-7-7 7-7" : "M9 5l7 7-7 7"} />
    </svg>
  );
}

function Notice({ topic }: { topic: SharedTopicItem }) {
  const date = formatTopicDate(topic.sharedAt);
  return (
    <div
      role="status"
      data-testid="shared-notice"
      className="mb-4 flex items-center gap-2 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-indigo-50 dark:bg-indigo-900/30 px-3 py-2 text-sm text-indigo-800 dark:text-indigo-200"
    >
      <svg aria-hidden="true" className="h-4 w-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M16 11V7a4 4 0 00-8 0v4m-2 0h12a1 1 0 011 1v7a1 1 0 01-1 1H6a1 1 0 01-1-1v-7a1 1 0 011-1z"
        />
      </svg>
      <span>{`Shared by ${topic.sharedByName}${date ? ` on ${date}` : ""} · read-only`}</span>
    </div>
  );
}

function Description({ topic }: { topic: SharedTopicItem }) {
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

function Linked({ topic, sharedTopics, onSelectTopic }: Pick<SharedTopicReaderProps, "sharedTopics" | "onSelectTopic"> & { topic: SharedTopicItem }) {
  const linked = sharedTopics.filter((t) => topic.linkedTopics?.includes(t._id!));
  if (linked.length === 0) return null;
  return (
    <section aria-labelledby={`shared-linked-${topic._id}`} className="mt-8 border-t border-gray-100 dark:border-gray-700 pt-4">
      <h3 id={`shared-linked-${topic._id}`} className={`${SECTION_LABEL} mb-2`}>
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
  );
}

function DesktopReader({ topic, sharedTopics, prevId, nextId, onPrev, onNext, onSelectTopic }: SharedTopicReaderProps) {
  if (!topic) {
    return (
      <div className="flex h-full items-center justify-center bg-white dark:bg-gray-900 p-6 text-center">
        <p role="status" className="text-sm text-gray-600 dark:text-gray-400">
          Select a shared topic to read it here.
        </p>
      </div>
    );
  }
  return (
    <section
      role="region"
      aria-label="Selected shared topic"
      className="min-h-0 min-w-0 overflow-y-auto bg-white dark:bg-gray-900 lg:h-full"
    >
      <div className="sticky top-0 z-10 flex items-center justify-end gap-1 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-900 px-4 py-2 md:px-8">
        <button type="button" aria-label="Previous topic" disabled={!prevId} onClick={onPrev} className={BTN_ICON}>
          <Chevron dir="left" />
        </button>
        <button type="button" aria-label="Next topic" disabled={!nextId} onClick={onNext} className={BTN_ICON}>
          <Chevron dir="right" />
        </button>
      </div>
      <article className="mx-auto w-full max-w-[860px] px-4 py-6 md:px-8 md:py-8">
        <Notice topic={topic} />
        <h2 tabIndex={-1} className="text-3xl font-bold text-gray-900 dark:text-white focus:outline-none">
          {topic.title}
        </h2>
        <Description topic={topic} />
        <Linked topic={topic} sharedTopics={sharedTopics} onSelectTopic={onSelectTopic} />
      </article>
    </section>
  );
}

const FOCUSABLE = 'button:not([disabled]), [href], input, select, textarea, [tabindex]:not([tabindex="-1"])';

function DialogReader({ topic, sharedTopics, prevId, nextId, onPrev, onNext, onClose, onSelectTopic }: SharedTopicReaderProps) {
  const dialogRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const topicId = topic?._id;
  const open = !!topic;

  useEffect(() => {
    if (!open) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape") onCloseRef.current();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open]);

  useEffect(() => {
    if (!topicId) return;
    const active = document.activeElement as HTMLElement | null;
    if (active?.closest("[data-reader-nav]")) return;
    headingRef.current?.focus();
  }, [topicId]);

  if (!topic) return null;
  const linked = sharedTopics.filter((t) => topic.linkedTopics?.includes(t._id!));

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
      aria-label="Shared topic reader"
      onKeyDown={trapTab}
      className="fixed inset-0 z-[60] flex flex-col bg-white dark:bg-gray-900"
    >
      <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-700 px-2 py-1">
        <button type="button" aria-label="Back to topics" onClick={onClose} className={BTN_ICON}>
          <Chevron dir="left" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <article className="mx-auto w-full max-w-[860px] px-4 py-5">
          <Notice topic={topic} />
          <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-bold text-gray-900 dark:text-white focus:outline-none">
            {topic.title}
          </h2>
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

export default function SharedTopicReader(props: SharedTopicReaderProps) {
  const isDesktop = useIsDesktop();
  return isDesktop ? <DesktopReader {...props} /> : <DialogReader {...props} />;
}
