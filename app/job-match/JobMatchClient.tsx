"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { useFeatureFlags } from "@/app/components/FeatureFlagsProvider";
import { addJobMatchGapsAsTopics, analyzeJobDescription } from "@/app/job-match-actions";
import { buildInterviewHref } from "@/lib/interview/setupPrefill";
import { JD_MAX, JD_MIN, type JobMatchSummary } from "@/lib/jobMatch/types";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white";
const BTN_PRIMARY = `inline-flex min-h-11 items-center justify-center rounded-lg bg-indigo-500 px-4 text-sm font-medium text-white hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
const BTN_OUTLINE = `inline-flex min-h-11 items-center justify-center rounded-lg border border-indigo-400 px-4 text-sm font-medium text-indigo-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`;
const CARD = "rounded-2xl border border-slate-800 bg-slate-900 p-4 sm:p-5";

function lengthError(trimmedLength: number): string | null {
  if (trimmedLength < JD_MIN) return `Paste at least ${JD_MIN} characters of the job description.`;
  if (trimmedLength > JD_MAX) return `The job description is too long. Keep it under ${JD_MAX} characters.`;
  return null;
}

export default function JobMatchClient({ initial }: { initial: JobMatchSummary | null }) {
  const flags = useFeatureFlags();
  const enabled = Boolean(flags.jobMatch?.enabled);
  const interviewOn = Boolean(flags.interview?.enabled);

  const [jd, setJd] = useState("");
  const [result, setResult] = useState<JobMatchSummary | null>(initial);
  const [error, setError] = useState<string | null>(null);
  const [touched, setTouched] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [adding, setAdding] = useState(false);

  if (!enabled) {
    return (
      <main className="mx-auto w-full max-w-3xl px-4 py-8">
        <h1 className="text-2xl font-extrabold">Job Match</h1>
        <p role="status" className="mt-3 text-sm text-slate-300">
          Job Match is turned off right now.
        </p>
      </main>
    );
  }

  const trimmedLength = jd.trim().length;
  const inlineError = touched ? lengthError(trimmedLength) : null;

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setStatus(null);
    const bad = lengthError(trimmedLength);
    if (bad) {
      setError(null);
      return;
    }
    setError(null);
    startTransition(async () => {
      try {
        const res = await analyzeJobDescription(jd);
        if (res.success) setResult(res.result);
        else setError(res.error);
      } catch {
        setError("Something went wrong. Please try again.");
      }
    });
  };

  const addGaps = async () => {
    setAdding(true);
    setError(null);
    setStatus(null);
    try {
      const res = await addJobMatchGapsAsTopics();
      if (res.success) {
        setStatus(
          res.added === 0
            ? "Those topics are already in your list."
            : `Added ${res.added} topic${res.added === 1 ? "" : "s"}${res.skipped ? ` (${res.skipped} already existed)` : ""}.`
        );
      } else {
        setError(res.error);
      }
    } catch {
      setError("Something went wrong. Please try again.");
    } finally {
      setAdding(false);
    }
  };

  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-6 sm:py-8">
      <div>
        <h1 className="text-2xl font-extrabold">Job Match</h1>
        <p className="mt-1 text-sm text-slate-300">
          Paste a job description to see which skills you already have and which to work on. We keep the summary only,
          never the pasted text.
        </p>
      </div>

      <form onSubmit={submit} className={`${CARD} flex flex-col gap-3`} noValidate>
        <label htmlFor="jd-input" className="text-sm font-medium">
          Job description
        </label>
        <textarea
          id="jd-input"
          value={jd}
          onChange={(e) => setJd(e.target.value)}
          onBlur={() => setTouched(true)}
          rows={10}
          aria-describedby="jd-count"
          aria-invalid={inlineError ? true : undefined}
          className={`w-full rounded-lg border border-slate-600 bg-slate-950 p-3 text-sm text-slate-50 placeholder:text-slate-400 ${FOCUS}`}
          placeholder="Paste the full job description here"
        />
        <p id="jd-count" aria-live="polite" className="text-xs text-slate-300">
          {trimmedLength} / {JD_MAX} characters (minimum {JD_MIN})
        </p>
        {inlineError && (
          <p role="alert" className="text-sm text-red-300">
            {inlineError}
          </p>
        )}
        {error && (
          <p role="alert" className="text-sm text-red-300">
            {error}
          </p>
        )}
        <div>
          <button type="submit" disabled={pending} className={`${BTN_PRIMARY} min-h-11`}>
            {pending ? "Analyzing..." : "Analyze job description"}
          </button>
        </div>
      </form>

      {status && (
        <p role="status" className="text-sm text-slate-200">
          {status}
        </p>
      )}

      {result && (
        <section aria-labelledby="jm-result" className={`${CARD} flex flex-col gap-5`}>
          <div>
            <h2 id="jm-result" className="text-lg font-bold">
              {result.role}
            </h2>
            <p className="text-sm text-slate-300">Level: {result.level}</p>
          </div>

          <div>
            <h3 className="text-base font-bold">Matched skills</h3>
            {result.matched.length === 0 ? (
              <p className="mt-1 text-sm text-slate-300">No matches yet. Upload your CV or add topics.</p>
            ) : (
              <ul className="mt-1 list-disc pl-5 text-sm text-slate-200">
                {result.matched.map((m) => (
                  <li key={m.skill}>
                    {m.skill} <span className="text-slate-300">({m.source === "cv" ? "from your CV" : "from your topics"})</span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <h3 className="text-base font-bold">Gaps</h3>
            {result.gaps.length === 0 ? (
              <p className="mt-1 text-sm text-slate-300">No gaps found. You cover every skill listed.</p>
            ) : (
              <ul className="mt-1 list-disc pl-5 text-sm text-slate-200">
                {result.gaps.map((g) => (
                  <li key={g.skill}>
                    {g.skill}{" "}
                    <span className="text-slate-300">
                      {g.reason === "weak"
                        ? `(weak${typeof g.averageScore === "number" ? `, interview average ${g.averageScore}` : ""})`
                        : "(missing)"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {result.plan.length > 0 && (
            <div>
              <h3 className="text-base font-bold">Prep plan</h3>
              <ol className="mt-1 list-decimal pl-5 text-sm text-slate-200">
                {result.plan.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ol>
            </div>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={addGaps}
              disabled={adding || result.gaps.length === 0}
              className={`${BTN_PRIMARY} min-h-11`}
            >
              {adding ? "Adding..." : "Add gaps as topics"}
            </button>
            {interviewOn && (
              <Link
                href={buildInterviewHref(
                  result.role,
                  [...result.gaps.map((g) => g.skill), ...result.matched.map((m) => m.skill)]
                )}
                className={`${BTN_OUTLINE} min-h-11`}
              >
                Start a mock interview for this role
              </Link>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
