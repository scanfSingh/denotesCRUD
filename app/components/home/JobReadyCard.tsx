"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type Dispatch, type ReactNode, type SetStateAction } from "react";
import type { JobReadyView } from "@/lib/jobReady/types";
import { useFeatureFlags } from "../FeatureFlagsProvider";
import type { ReadinessView } from "@/lib/jobReady/readiness";
import type { SourceStatus } from "./useHomeData";
import type { TrendPoint } from "@/lib/interview/progress";
import ReadinessSummary, { PREPARING_SUMMARY } from "./ReadinessSummary";
import { getCvStopped } from "./cvStopped";
import { useCvUpload } from "./useCvUpload";
import ShareReportCardButton from "./ShareReportCardButton";
import { computeJobReadyVerdict } from "@/lib/interview/jobReadyVerdict";
import PrivacyLink from "../PrivacyLink";

interface Props {
  source: { status: SourceStatus; data: JobReadyView };
  setView: Dispatch<SetStateAction<JobReadyView>>;
  /** Called when topics were created so other home sections can refresh. */
  onTopicsChanged?: () => void;
  /** Readiness data for the "How job-ready am I?" done state (flag gated by the card). */
  readiness?: { status: SourceStatus; data: ReadinessView; reload: () => void };
  /** Interview trend for the verdict inside the readiness summary (verdict flag on). */
  verdict?: { status: SourceStatus; trend: TrendPoint[]; reload: () => void };
}

const sectionCls =
  "rounded-2xl border border-slate-800 bg-slate-900 px-3.5 sm:px-5 py-3 sm:py-4 flex flex-col gap-3";
const primaryBtn =
  "inline-flex items-center justify-center min-h-11 rounded-lg bg-indigo-500 px-4 text-sm font-medium text-white hover:bg-indigo-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-300 disabled:opacity-60 disabled:cursor-not-allowed";
const secondaryBtn =
  "inline-flex items-center justify-center min-h-11 rounded-lg border border-indigo-400 px-4 text-sm font-medium text-indigo-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";
const linkCls =
  "text-[13px] font-medium text-indigo-300 hover:text-indigo-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";

export default function JobReadyCard({ source, setView, onTopicsChanged, readiness, verdict }: Props) {
  const flags = useFeatureFlags();
  const flagOn = Boolean(flags.jobReady?.cvOnboarding) && Boolean(flags.topics?.enabled);
  const summaryOn =
    flagOn &&
    Boolean(flags.jobReady?.readinessSummary) &&
    Boolean(flags.interview?.enabled) &&
    Boolean(flags.interview?.progressTracking);
  const ready = source.status === "ready";
  const shareOn =
    Boolean(flags.jobReady?.reportCard) &&
    Boolean(flags.interview?.jobReadyVerdict) &&
    verdict?.status === "ready" &&
    computeJobReadyVerdict(verdict.trend).status === "ready";
  // Set by a run or Retry on this page, so a summary that was there at page load is not announced.
  const [refreshed, setRefreshed] = useState(false);
  const cv = useCvUpload(
    ready ? source.data : null,
    (next) => setView(next),
    (next) => {
      if (summaryOn && readiness && next.generation?.status === "done") {
        // First: its status leaves "ready" in this same render, so earlier figures never show.
        readiness.reload();
        setRefreshed(true);
      }
      onTopicsChanged?.();
    },
    // The topics made before a run stopped are saved.
    () => onTopicsChanged?.()
  );
  const [dismissFailed, setDismissFailed] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const retryRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const focusHeadingRef = useRef(false);

  const view = cv.view ?? (ready ? source.data : null);
  const gen = view?.generation ?? null;
  const doneCount = gen?.done ?? 0;
  const stopped = getCvStopped(cv, gen);

  // Focus Try again, but not while the user is busy elsewhere on the page.
  const canTryAgain =
    Boolean(stopped) || (cv.phase === "idle" && (gen?.status === "partial" || gen?.status === "plan_failed"));
  useEffect(() => {
    if (!canTryAgain) return;
    const active = document.activeElement;
    if (!active || active === document.body || cardRef.current?.contains(active)) retryRef.current?.focus();
  }, [canTryAgain]);

  // Try again and Retry go away when used: the heading takes over focus.
  useEffect(() => {
    if (!focusHeadingRef.current) return;
    focusHeadingRef.current = false;
    headingRef.current?.focus();
  });

  if (!flagOn) return null;
  if (source.status === "loading") {
    return (
      <section aria-busy="true" aria-label="Get job ready" data-testid="job-ready-skeleton" className={`${sectionCls} animate-pulse motion-reduce:animate-none`}>
        <div className="h-5 w-1/3 rounded bg-slate-800" />
        <div className="h-4 w-2/3 rounded bg-slate-800" />
        <span className="sr-only">Loading</span>
      </section>
    );
  }
  if (!ready || !view || !view.enabled || !view.aiConfigured) return null;

  const busy = cv.phase !== "idle";
  const active = gen?.status === "planned" || gen?.status === "running";
  const working = busy || (active && !stopped);
  const uploading = cv.phase === "uploading";
  const total = gen?.total ?? 0;
  const workingText =
    uploading || !gen || total === 0
      ? "Reading your CV and planning topics"
      : `Creating topics, ${doneCount} of ${total}`;
  // Readiness summary replaces "CV topics ready" once it has CV topics to show.
  const summary =
    !working &&
    !stopped &&
    gen?.status === "done" &&
    summaryOn &&
    readiness &&
    (readiness.status !== "ready" || (readiness.data.enabled && readiness.data.totalCvTopics > 0))
      ? readiness
      : null;

  const onFile = (file: File | undefined) => {
    if (file) void cv.upload(file);
    if (fileRef.current) fileRef.current.value = "";
  };

  const dismiss = async () => {
    setDismissFailed(false);
    const result = await import("@/app/job-ready-actions")
      .then((mod) => mod.dismissCvPrompt())
      .catch(() => null);
    if (result?.success) setView((prev) => ({ ...prev, dismissed: true }));
    else setDismissFailed(true);
  };

  const fileInput = (id: string, label: string, variant: "primary" | "secondary") => (
    <>
      <label htmlFor={id} className={`${variant === "primary" ? primaryBtn : secondaryBtn} cursor-pointer focus-within:ring-2 focus-within:ring-indigo-300`}>
        {label}
      </label>
      <input
        id={id}
        ref={fileRef}
        type="file"
        accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        className="sr-only"
        aria-describedby={cv.error ? "job-ready-error" : undefined}
        onChange={(e) => onFile(e.target.files?.[0])}
      />
    </>
  );

  const tryAgain = () => {
    focusHeadingRef.current = true;
    void cv.retry();
  };

  const title = (text: string) => (
    <h2
      id="job-ready-title"
      ref={headingRef}
      tabIndex={-1}
      className="text-[15px] sm:text-base font-semibold text-slate-50 focus:outline-none"
    >
      {text}
    </h2>
  );

  // Under every upload control; on its own line in the wrapping rows.
  const privacyLink = <PrivacyLink variant="form" className={`${linkCls} flex min-h-11 w-full items-center underline`} />;

  const retryControls = (
    <div className="flex flex-wrap items-center gap-3">
      <button ref={retryRef} type="button" onClick={tryAgain} className={primaryBtn}>
        Try again
      </button>
      {fileInput("job-ready-replace", "Replace CV", "secondary")}
      {privacyLink}
    </div>
  );

  const errorLine = cv.error && (
    <p id="job-ready-error" role="alert" className="text-sm text-red-300">
      {cv.error}
    </p>
  );

  const renderState = (): ReactNode => {
    // Stopped part-way: goes before every other state
    if (stopped) {
      return (
        <section aria-labelledby="job-ready-title" className={sectionCls}>
          {title("Get job ready")}
          <div id="job-ready-error" role="alert" className="text-sm text-red-300">
            {stopped.text}
            {stopped.saved && <span className="block">{stopped.saved}</span>}
          </div>
          {retryControls}
        </section>
      );
    }

    // 3. Working
    if (working) {
      return (
        <section aria-labelledby="job-ready-title" className={sectionCls}>
          {title("Get job ready")}
          <p className="text-sm text-slate-200">{workingText}</p>
          <div
            role="progressbar"
            aria-label="CV topic creation progress"
            aria-valuemin={0}
            aria-valuemax={uploading || total === 0 ? undefined : total}
            aria-valuenow={uploading || total === 0 ? undefined : doneCount}
            aria-valuetext={workingText}
            className="h-2 w-full overflow-hidden rounded-full bg-slate-800"
          >
            <div
              className="h-full rounded-full bg-indigo-400 transition-[width]"
              style={{ width: uploading || total === 0 ? "15%" : `${Math.round((doneCount / total) * 100)}%` }}
            />
          </div>
          <p className="text-xs text-slate-300">You can keep using Denotes while this finishes.</p>
        </section>
      );
    }

    // 4. Partial or failed
    if (gen?.status === "partial" || gen?.status === "plan_failed") {
      const planFailed = gen.status === "plan_failed";
      return (
        <section aria-labelledby="job-ready-title" className={sectionCls}>
          {title("Get job ready")}
          <div id="job-ready-error" role="alert" className="text-sm text-red-300">
            {planFailed
              ? "We saved your CV but couldn't reach the AI to plan your topics."
              : `Created ${gen.done} of ${gen.total} topics. ${gen.failed} didn't finish.`}
            {cv.error && <span className="block">{cv.error}</span>}
          </div>
          {retryControls}
        </section>
      );
    }

    // 5. Done
    if (gen?.status === "done") {
      if (summary) {
        return (
          <ReadinessSummary
            status={summary.status}
            data={summary.data}
            onRetry={() => {
              focusHeadingRef.current = true;
              setRefreshed(true);
              summary.reload();
            }}
            headingRef={headingRef}
            interviewEnabled={Boolean(flags.interview?.enabled)}
            topicsCount={summary.status === "ready" ? summary.data.totalCvTopics : doneCount}
            replaceControl={
              <>
                {fileInput("job-ready-replace", "Replace CV", "secondary")}
                {privacyLink}
              </>
            }
            errorLine={errorLine}
            verdict={verdict}
            shareControl={shareOn ? <ShareReportCardButton /> : undefined}
          />
        );
      }
      return (
        <section aria-labelledby="job-ready-title" className={`${sectionCls} sm:flex-row sm:items-center`}>
          <div className="min-w-0 flex-1">
            {title("CV topics ready")}
            <p className="text-sm text-slate-200">
              {doneCount} {doneCount === 1 ? "topic" : "topics"} in From my CV.{" "}
              <Link href="/topics" className={linkCls}>
                Open topics
              </Link>
            </p>
            {errorLine}
            {privacyLink}
          </div>
          {fileInput("job-ready-replace", "Replace CV", "secondary")}
        </section>
      );
    }

    if (view.dismissed) return null;

    // 2. CV stored, no topics yet
    if (view.hasCv) {
      return (
        <section aria-labelledby="job-ready-title" className={sectionCls}>
          <div className="flex items-start gap-3">
            <div className="min-w-0 flex-1">
              {title("Turn your CV into study topics")}
              <p className="text-sm text-slate-200">We&apos;ll create topics with short study notes from the CV you already uploaded.</p>
            </div>
            <DismissButton onClick={dismiss} />
          </div>
          {errorLine}
          {dismissFailed && <p role="alert" className="text-sm text-red-300">Couldn&apos;t dismiss this. Please try again.</p>}
          <div className="flex flex-wrap items-center gap-3">
            <button type="button" onClick={() => void cv.start()} className={primaryBtn}>
              Create topics
            </button>
            {fileInput("job-ready-replace", "Replace CV", "secondary")}
            {privacyLink}
          </div>
        </section>
      );
    }

    // 1. No CV
    return (
      <section aria-labelledby="job-ready-title" className={sectionCls}>
        <div className="flex items-start gap-3">
          <div className="min-w-0 flex-1">
            {title("Get job ready: upload your CV")}
            <p className="text-sm text-slate-200">We&apos;ll turn it into study topics and notes.</p>
          </div>
          <DismissButton onClick={dismiss} />
        </div>
        {errorLine}
        {dismissFailed && <p role="alert" className="text-sm text-red-300">Couldn&apos;t dismiss this. Please try again.</p>}
        <div>{fileInput("job-ready-upload", "Upload CV (PDF or DOCX, up to 5 MB)", "primary")}</div>
        {privacyLink}
      </section>
    );
  };

  const card = renderState();
  if (!card) return null;

  let announcement = "";
  if (working) announcement = workingText;
  else if (summary && (summary.status === "loading" || summary.status === "idle")) announcement = PREPARING_SUMMARY;
  else if (summary?.status === "ready" && refreshed) announcement = "Your readiness summary is ready.";

  // One live region for every state, so each change is read. Errors are alerts and are not repeated in it.
  return (
    <div ref={cardRef} className="relative">
      {card}
      <p role="status" aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

function DismissButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Dismiss CV prompt"
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-slate-300 hover:bg-slate-800 hover:text-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
    >
      <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
      </svg>
    </button>
  );
}
