"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CLIENT_MAX_CV_BYTES } from "@/lib/jobReady/config";
import type { JobReadyView } from "@/lib/jobReady/types";

export type CvPhase = "idle" | "uploading" | "generating";

/** A run whose status, done and failed counts stay unchanged this long is stopped. */
export const STALL_MS = 180_000;

const POLL_DELAY_MS = 2000;
const UNREACHABLE = "Couldn't reach the server. Check your connection and try again.";
const ACTIVE = new Set(["planned", "running"]);

/** Client-side pre-check; the server validates again. Returns an error message or null. */
export function validateCvFile(file: File): string | null {
  const name = file.name.toLowerCase();
  if (!name.endsWith(".pdf") && !name.endsWith(".docx")) return "Only PDF or DOCX files are supported.";
  if (file.size > CLIENT_MAX_CV_BYTES) return "That file is too large (max 5 MB).";
  return null;
}

async function readJson(res: Response): Promise<{ view?: JobReadyView; error?: string }> {
  try {
    return await res.json();
  } catch {
    return {};
  }
}

const isActive = (view: JobReadyView | null) => ACTIVE.has(view?.generation?.status ?? "");

const progressKey = (view: JobReadyView | null) => {
  const gen = view?.generation;
  return gen ? `${gen.status}|${gen.done}|${gen.failed}` : "";
};

/** One upload or one generate loop. */
interface Run {
  kind: "uploading" | "generating";
  controller: AbortController;
  progress: string;
  timer?: ReturnType<typeof setTimeout>;
}

/**
 * Shared by the home card and the Profile CV section: validates and uploads
 * a CV, then loops the generate route (3 topics per call) until the plan is
 * done, partial or failed. Resumes on mount when a previous run was left
 * mid-way. The view it exposes starts from `initial` and is kept in sync.
 * After every await, a run that is no longer the current one stops without
 * touching state.
 */
export function useCvUpload(
  initial: JobReadyView | null,
  onChange?: (view: JobReadyView) => void,
  /** Once per run of this page that ends "done" or "partial", in the same tick as onChange. */
  onFinished?: (view: JobReadyView) => void,
  /** Once per generating run of this page that ends early: an error, a lost connection or no progress. */
  onStopped?: () => void
) {
  const [view, setView] = useState<JobReadyView | null>(initial);
  const [phase, setPhase] = useState<CvPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const [stalled, setStalled] = useState(false);
  const runRef = useRef<Run | null>(null);
  const viewRef = useRef(initial);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const onFinishedRef = useRef(onFinished);
  onFinishedRef.current = onFinished;
  const onStoppedRef = useRef(onStopped);
  onStoppedRef.current = onStopped;

  const end = useCallback((run: Run) => {
    if (runRef.current !== run) return;
    clearTimeout(run.timer);
    runRef.current = null;
    setPhase("idle");
  }, []);

  const stopEarly = useCallback(
    (run: Run) => {
      if (runRef.current !== run) return;
      end(run);
      onStoppedRef.current?.();
    },
    [end]
  );

  const armTimer = useCallback(
    (run: Run) => {
      clearTimeout(run.timer);
      run.timer = setTimeout(() => {
        // During the upload there may be no plan to continue yet.
        if (run.kind === "uploading") {
          end(run);
          setError(UNREACHABLE);
        } else {
          stopEarly(run);
          setStalled(true);
        }
        run.controller.abort();
      }, STALL_MS);
    },
    [end, stopEarly]
  );

  const begin = useCallback(
    (kind: Run["kind"]) => {
      const run: Run = { kind, controller: new AbortController(), progress: progressKey(viewRef.current) };
      runRef.current = run;
      armTimer(run);
      setPhase(kind);
      setError(null);
      setStalled(false);
      return run;
    },
    [armTimer]
  );

  // Leaving the page ends the run here; its request may still finish on the server.
  useEffect(
    () => () => {
      clearTimeout(runRef.current?.timer);
      runRef.current = null;
    },
    []
  );

  useEffect(() => {
    if (!initial || runRef.current) return;
    viewRef.current = initial;
    setView(initial);
    if (!isActive(initial)) setStalled(false);
  }, [initial]);

  const apply = useCallback(
    (run: Run, next: JobReadyView) => {
      viewRef.current = next;
      setView(next);
      onChangeRef.current?.(next);
      const progress = progressKey(next);
      if (progress === run.progress) return;
      run.progress = progress;
      armTimer(run);
    },
    [armTimer]
  );

  const finish = useCallback((next: JobReadyView) => {
    const status = next.generation?.status;
    if (status === "done" || status === "partial") onFinishedRef.current?.(next);
  }, []);

  const loop = useCallback(async () => {
    if (runRef.current) return;
    const run = begin("generating");
    const current = () => runRef.current === run;
    let lastDone = -1;
    try {
      for (;;) {
        const res = await fetch("/api/job-ready/cv/generate", { method: "POST", signal: run.controller.signal });
        const body = await readJson(res);
        if (!current()) return;
        if (!res.ok || !body.view) {
          setError(body.error ?? "Couldn't create your topics. Please try again.");
          stopEarly(run);
          return;
        }
        apply(run, body.view);
        const gen = body.view.generation;
        if (!gen || !ACTIVE.has(gen.status)) {
          finish(body.view);
          break;
        }
        // Another tab holds the lock, or nothing moved: wait before polling again.
        if (gen.done === lastDone) await new Promise((r) => setTimeout(r, POLL_DELAY_MS));
        lastDone = gen.done;
        if (!current()) return;
      }
    } catch {
      if (current()) setError(UNREACHABLE);
      stopEarly(run);
    } finally {
      end(run);
    }
  }, [apply, begin, end, finish, stopEarly]);

  // Resume a run that was left mid-way (refresh, closed tab).
  useEffect(() => {
    if (initial?.enabled && initial.aiConfigured && isActive(initial)) void loop();
    // Only on first sight of the initial view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.generation?.status === undefined]);

  const upload = useCallback(
    async (file: File) => {
      if (runRef.current) return;
      const invalid = validateCvFile(file);
      if (invalid) {
        setStalled(false);
        setError(invalid);
        return;
      }
      const run = begin("uploading");
      const current = () => runRef.current === run;
      let continueLoop = false;
      try {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch("/api/job-ready/cv", { method: "POST", body, signal: run.controller.signal });
        const json = await readJson(res);
        if (!current()) return;
        if (json.view) apply(run, json.view);
        if (!res.ok) {
          setError(json.error ?? "Couldn't upload your CV. Please try again.");
        } else if (json.view) {
          if (isActive(json.view)) continueLoop = true;
          else finish(json.view);
        }
      } catch {
        if (current()) setError(UNREACHABLE);
      } finally {
        end(run);
      }
      if (continueLoop) await loop();
    },
    [apply, begin, end, finish, loop]
  );

  return { view, phase, error, stalled, upload, retry: loop, start: loop, clearError: () => setError(null) };
}
