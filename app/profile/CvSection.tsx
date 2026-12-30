"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  deleteMyCv,
  getCvCleanupCounts,
  getJobReadyState,
  restoreCvPrompt,
  restoreSkippedCvTopics,
  setInterviewFeedbackAppend,
} from "@/app/job-ready-actions";
import { useFeatureFlags } from "@/app/components/FeatureFlagsProvider";
import { getCvStopped } from "@/app/components/home/cvStopped";
import { useCvUpload } from "@/app/components/home/useCvUpload";
import type { JobReadyView } from "@/lib/jobReady/types";
import PrivacyLink from "@/app/components/PrivacyLink";

const card =
  "mt-6 bg-white dark:bg-gray-800 mono:bg-white rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 mono:border-black p-6";
const heading = "text-lg font-semibold text-gray-900 dark:text-white mono:text-black flex items-center gap-2";
const bodyText = "text-sm text-gray-700 dark:text-gray-300 mono:text-black";
const primaryBtn =
  "inline-flex items-center justify-center min-h-11 px-4 rounded-lg bg-indigo-600 mono:bg-black text-white text-sm font-medium hover:bg-indigo-700 mono:hover:bg-gray-800 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 disabled:cursor-not-allowed";
const outlineBtn =
  "inline-flex items-center justify-center min-h-11 px-4 rounded-lg border-2 border-gray-300 dark:border-gray-600 mono:border-black text-sm font-medium text-gray-700 dark:text-gray-200 mono:text-black hover:bg-gray-100 dark:hover:bg-gray-700 mono:hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-gray-500 cursor-pointer";
const dangerBtn =
  "inline-flex items-center justify-center min-h-11 px-4 rounded-lg border-2 border-red-600 mono:border-black text-sm font-medium text-red-700 dark:text-red-300 mono:text-black hover:bg-red-50 dark:hover:bg-red-900/20 mono:hover:bg-gray-200 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-red-500";

const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

export default function CvSection() {
  const flags = useFeatureFlags();
  const flagOn = Boolean(flags.jobReady?.cvOnboarding) && Boolean(flags.topics?.enabled);
  const feedbackOn =
    flagOn &&
    Boolean(flags.jobReady?.interviewFeedback) &&
    Boolean(flags.interview?.enabled) &&
    Boolean(flags.interview?.progressTracking);
  // null = follow the loaded view; set while/after the user flips the toggle.
  const [appendOverride, setAppendOverride] = useState<boolean | null>(null);
  const [initial, setInitial] = useState<JobReadyView | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteTopics, setDeleteTopics] = useState(false);
  const [scrub, setScrub] = useState(false);
  // null = loading or unavailable; the warning then shows without numbers.
  const [cleanup, setCleanup] = useState<{ topics: number; kept: number; subtopics: number; notes: number } | null>(
    null
  );
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);

  const cv = useCvUpload(initial, (next) => setInitial(next));
  const view = cv.view;

  const load = useCallback(() => {
    getJobReadyState()
      .then((v) => setInitial(v))
      .catch(() => setLoadFailed(true));
  }, []);

  useEffect(() => {
    if (flagOn) load();
  }, [flagOn, load]);

  // Fetched each time the delete choice is shown; cleared so old numbers never reappear.
  useEffect(() => {
    if (!dialogOpen || !deleteTopics) return;
    let current = true;
    getCvCleanupCounts()
      .then((r) => {
        if (current && r.success) setCleanup(r);
      })
      .catch(() => {});
    return () => {
      current = false;
      setCleanup(null);
    };
  }, [dialogOpen, deleteTopics]);

  // Focus the safe default (Cancel) on open; return focus to the trigger on close.
  useEffect(() => {
    if (!dialogOpen) return;
    const trigger = triggerRef.current;
    cancelRef.current?.focus();
    return () => trigger?.focus();
  }, [dialogOpen]);

  // Escape closes (not while deleting); Tab stays inside the dialog.
  useEffect(() => {
    if (!dialogOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (!deleting) setDialogOpen(false);
        return;
      }
      if (e.key !== "Tab") return;
      const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(
        "input:not([disabled]), button:not([disabled])"
      );
      if (!focusable || focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      const active = document.activeElement;
      if (!dialogRef.current?.contains(active)) {
        e.preventDefault();
        first.focus();
      } else if (e.shiftKey && active === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [dialogOpen, deleting]);

  if (!flagOn) return null;
  if (loadFailed) {
    return (
      <section aria-labelledby="cv-section-title" className={card}>
        <h2 id="cv-section-title" className={heading}>Career / CV</h2>
        <p role="alert" className="mt-3 text-sm text-red-700 dark:text-red-300 mono:text-black">Couldn&apos;t load your CV details.</p>
      </section>
    );
  }
  if (!view || !view.enabled) return null;

  const gen = view.generation;
  const stopped = getCvStopped(cv, gen);
  const working = cv.phase !== "idle" || (!stopped && (gen?.status === "planned" || gen?.status === "running"));

  const confirmDelete = async () => {
    setDeleting(true);
    const result = await deleteMyCv({ deleteTopics, scrubPastInterviews: scrub }).catch(() => null);
    setDeleting(false);
    if (!result?.success) {
      setNotice(result?.error ?? "Couldn't delete your CV. Please try again.");
      return;
    }
    setDialogOpen(false);
    setDeleteTopics(false);
    setScrub(false);
    setNotice(
      `CV deleted. ${result.removedTopics} topics removed, ${result.keptTopics} kept.` +
        (scrub ? ` CV text cleared from ${result.scrubbedSessions} past interviews.` : "")
    );
    load();
  };

  const appendOn = appendOverride ?? view.feedbackAppend !== false;
  const toggleAppend = async (next: boolean) => {
    const previous = appendOn;
    setAppendOverride(next);
    const result = await setInterviewFeedbackAppend(next).catch(() => null);
    if (!result?.success) {
      setAppendOverride(previous);
      setNotice("Couldn't save that setting. Please try again.");
    }
  };

  const restorePrompt = async () => {
    setBusy(true);
    const result = await restoreCvPrompt().catch(() => null);
    setBusy(false);
    if (result?.success) {
      setNotice("The CV prompt will show on your home page again.");
      load();
    } else setNotice("Couldn't restore the prompt. Please try again.");
  };

  const restoreSkipped = async () => {
    setBusy(true);
    const result = await restoreSkippedCvTopics().catch(() => null);
    setBusy(false);
    if (result?.success) {
      setNotice("Skipped topics restored. Replace your CV or create topics again to bring them back.");
      load();
    } else setNotice("Couldn't restore skipped topics. Please try again.");
  };

  return (
    <section aria-labelledby="cv-section-title" className={card}>
      <h2 id="cv-section-title" className={heading}>Career / CV</h2>

      <div className="mt-4 space-y-3">
        {view.hasCv ? (
          <p className={bodyText}>
            CV on file: <span className="font-medium">{view.fileName}</span>
            {view.updatedAt && <> (updated {new Date(view.updatedAt).toLocaleDateString()})</>}
          </p>
        ) : (
          <p className={bodyText}>No CV on file. Upload one and we&apos;ll turn it into study topics.</p>
        )}

        {gen && gen.status === "done" && (
          <p className={bodyText}>{gen.done} topics created from your CV.</p>
        )}
        {gen && (gen.status === "partial" || gen.status === "plan_failed") && !working && !stopped && (
          <p role="alert" className="text-sm text-red-700 dark:text-red-300 mono:text-black">
            Topic creation didn&apos;t finish.{" "}
            <button type="button" onClick={() => void cv.retry()} className="underline font-medium">
              Try again
            </button>
          </p>
        )}
        {working && (
          <p role="status" aria-live="polite" className={bodyText}>
            {gen && gen.total > 0 ? `Creating topics, ${gen.done} of ${gen.total}` : "Reading your CV and planning topics"}
          </p>
        )}
        {stopped && (
          <div id="cv-section-error" role="alert" className="text-sm text-red-700 dark:text-red-300 mono:text-black">
            {stopped.text}
            {stopped.saved && <span className="block">{stopped.saved}</span>}{" "}
            <button type="button" onClick={() => void cv.retry()} className="underline font-medium">
              Try again
            </button>
          </div>
        )}
        {cv.error && !stopped && (
          <p id="cv-section-error" role="alert" className="text-sm text-red-700 dark:text-red-300 mono:text-black">
            {cv.error}
          </p>
        )}

        <p className={bodyText}>Past mock interviews keep a copy of your CV text.</p>

        {feedbackOn && (
          <div className="space-y-1">
            <label className={`flex items-start gap-2 min-h-11 ${bodyText}`}>
              <input
                type="checkbox"
                checked={appendOn}
                onChange={(e) => void toggleAppend(e.target.checked)}
                aria-describedby="cv-feedback-append-help"
                className="mt-1"
              />
              Add interview feedback to my CV topics
            </label>
            <p id="cv-feedback-append-help" className="text-xs text-gray-700 dark:text-gray-300 mono:text-black">
              Adds dated feedback and tips from your mock interviews to your CV topic pages. Your own text is never changed.
            </p>
          </div>
        )}

        <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-1">
          <label htmlFor="cv-section-file" className={outlineBtn}>
            {view.hasCv ? "Replace CV" : "Upload CV (PDF or DOCX, up to 5 MB)"}
          </label>
          <input
            id="cv-section-file"
            ref={fileRef}
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="sr-only"
            disabled={working}
            aria-describedby={cv.error ? "cv-section-error" : undefined}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) void cv.upload(file);
              if (fileRef.current) fileRef.current.value = "";
            }}
          />
          {view.hasCv && (
            <button type="button" ref={triggerRef} onClick={() => setDialogOpen(true)} className={dangerBtn}>
              Delete CV
            </button>
          )}
          {view.dismissed && (
            <button type="button" onClick={restorePrompt} disabled={busy} className={outlineBtn}>
              Show the CV prompt on home again
            </button>
          )}
          {view.skippedCount > 0 && (
            <button type="button" onClick={restoreSkipped} disabled={busy} className={outlineBtn}>
              Restore skipped topics ({view.skippedCount})
            </button>
          )}
        </div>

        <PrivacyLink
          variant="form"
          className="flex min-h-11 w-fit items-center text-sm underline text-blue-700 dark:text-blue-300 mono:text-black"
        />

        {notice && (
          <p role="status" className={bodyText}>
            {notice}
          </p>
        )}
      </div>

      {dialogOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black p-4" role="presentation">
          <div
            ref={dialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="cv-delete-title"
            className="w-full max-w-md rounded-2xl bg-white dark:bg-gray-800 mono:bg-white border border-gray-200 dark:border-gray-700 mono:border-black p-6 space-y-4"
          >
            <h3 id="cv-delete-title" className="text-lg font-semibold text-gray-900 dark:text-white mono:text-black">
              Delete your CV?
            </h3>
            <p className={bodyText}>This removes your stored CV text. The original file is never kept.</p>

            <fieldset className="space-y-2">
              <legend className="text-sm font-medium text-gray-900 dark:text-white mono:text-black">Generated topics</legend>
              <label className={`flex items-start gap-2 ${bodyText}`}>
                <input type="radio" name="cv-topics" checked={!deleteTopics} onChange={() => setDeleteTopics(false)} className="mt-1" />
                Keep all generated topics
              </label>
              <label className={`flex items-start gap-2 ${bodyText}`}>
                <input type="radio" name="cv-topics" checked={deleteTopics} onChange={() => setDeleteTopics(true)} className="mt-1" />
                Delete topics I haven&apos;t edited
              </label>
              {deleteTopics && (
                <p className="text-xs text-gray-700 dark:text-gray-300 mono:text-black">
                  {cleanup
                    ? `Removes ${plural(cleanup.topics, "topic")} you haven't edited and keeps ${cleanup.kept}. Also deletes ${plural(cleanup.subtopics, "subtopic")} under them and ${plural(cleanup.notes, "note")} on those subtopics.`
                    : "Subtopics under them, and those subtopics' notes, are deleted too."}{" "}
                  This cannot be undone. A topic is kept, with everything under it, if you changed its title,
                  description or subject, moved it under another topic, or linked it. Older topics saved at any time are
                  also kept. Notes directly on the removed topics are kept.
                </p>
              )}
              {feedbackOn && (
                <p className="text-xs text-gray-700 dark:text-gray-300 mono:text-black">
                  Interview feedback added to those topics is removed with them.
                </p>
              )}
            </fieldset>

            <div className="space-y-1">
              <label className={`flex items-start gap-2 ${bodyText}`}>
                <input type="checkbox" checked={scrub} onChange={(e) => setScrub(e.target.checked)} className="mt-1" />
                Also remove my CV text from past mock interviews
              </label>
              <p className="text-xs text-gray-700 dark:text-gray-300 mono:text-black">
                {scrub
                  ? "CV text and file names are cleared from all your past mock interviews. Scores, answers and feedback stay. An interview in progress continues without your CV."
                  : "Past mock interviews keep a copy of your CV text."}
              </p>
            </div>

            <div className="flex gap-3 justify-end pt-2">
              <button type="button" ref={cancelRef} onClick={() => setDialogOpen(false)} disabled={deleting} className={outlineBtn}>
                Cancel
              </button>
              <button type="button" onClick={confirmDelete} disabled={deleting} className={primaryBtn}>
                {deleting ? "Deleting..." : "Delete CV"}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
