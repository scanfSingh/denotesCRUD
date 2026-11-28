"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CLIENT_MAX_CV_BYTES } from "@/lib/jobReady/config";
import type { JobReadyView } from "@/lib/jobReady/types";

export type CvPhase = "idle" | "uploading" | "generating";

const POLL_DELAY_MS = 2000;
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

/**
 * Shared by the home card and the Profile CV section: validates and uploads
 * a CV, then loops the generate route (3 topics per call) until the plan is
 * done, partial or failed. Resumes on mount when a previous run was left
 * mid-way. The view it exposes starts from `initial` and is kept in sync.
 */
export function useCvUpload(initial: JobReadyView | null, onChange?: (view: JobReadyView) => void) {
  const [view, setView] = useState<JobReadyView | null>(initial);
  const [phase, setPhase] = useState<CvPhase>("idle");
  const [error, setError] = useState<string | null>(null);
  const runningRef = useRef(false);
  const mountedRef = useRef(true);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (initial && !runningRef.current) setView(initial);
  }, [initial]);

  const apply = useCallback((next: JobReadyView) => {
    if (!mountedRef.current) return;
    setView(next);
    onChangeRef.current?.(next);
  }, []);

  const loop = useCallback(async () => {
    if (runningRef.current) return;
    runningRef.current = true;
    setPhase("generating");
    setError(null);
    let lastDone = -1;
    try {
      for (;;) {
        const res = await fetch("/api/job-ready/cv/generate", { method: "POST" });
        const body = await readJson(res);
        if (!res.ok || !body.view) {
          if (mountedRef.current) setError(body.error ?? "Couldn't create your topics. Please try again.");
          break;
        }
        apply(body.view);
        const gen = body.view.generation;
        if (!gen || !ACTIVE.has(gen.status)) break;
        // Another tab holds the lock, or nothing moved: wait before polling again.
        if (gen.done === lastDone) await new Promise((r) => setTimeout(r, POLL_DELAY_MS));
        lastDone = gen.done;
        if (!mountedRef.current) break;
      }
    } catch {
      if (mountedRef.current) setError("Couldn't reach the server. Check your connection and try again.");
    } finally {
      runningRef.current = false;
      if (mountedRef.current) setPhase("idle");
    }
  }, [apply]);

  // Resume a run that was left mid-way (refresh, closed tab).
  useEffect(() => {
    const status = initial?.generation?.status;
    if (initial?.enabled && initial.aiConfigured && status && ACTIVE.has(status)) void loop();
    // Only on first sight of the initial view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial?.generation?.status === undefined]);

  const upload = useCallback(
    async (file: File) => {
      if (runningRef.current) return;
      const invalid = validateCvFile(file);
      if (invalid) {
        setError(invalid);
        return;
      }
      setError(null);
      runningRef.current = true;
      setPhase("uploading");
      let continueLoop = false;
      try {
        const body = new FormData();
        body.append("file", file);
        const res = await fetch("/api/job-ready/cv", { method: "POST", body });
        const json = await readJson(res);
        if (json.view) apply(json.view);
        if (!res.ok) {
          if (mountedRef.current) setError(json.error ?? "Couldn't upload your CV. Please try again.");
        } else if (json.view?.generation && ACTIVE.has(json.view.generation.status)) {
          continueLoop = true;
        }
      } catch {
        if (mountedRef.current) setError("Couldn't reach the server. Check your connection and try again.");
      } finally {
        runningRef.current = false;
        if (mountedRef.current) setPhase("idle");
      }
      if (continueLoop) await loop();
    },
    [apply, loop]
  );

  return { view, phase, error, upload, retry: loop, start: loop, clearError: () => setError(null) };
}
