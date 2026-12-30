"use client";

import { useEffect, useId, useRef } from "react";

const FOCUS = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-purple-400";
const ACTION = `inline-flex min-h-11 w-full items-center justify-center rounded-lg px-4 text-sm font-medium transition-colors aria-disabled:cursor-not-allowed aria-disabled:opacity-50 sm:w-auto ${FOCUS}`;

interface Props {
  /** Only used to notice a new failure. Its text is never shown or logged. */
  error: Error;
  onRetry: () => void;
  pending?: boolean;
}

/** Text and buttons of both error pages. Needs no router, flags or session. */
export default function ErrorContent({ error, onRetry, pending = false }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const textId = useId();

  useEffect(() => {
    headingRef.current?.focus();
  }, [error]);

  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-slate-950 px-4 text-center text-slate-100">
      <h1
        ref={headingRef}
        tabIndex={-1}
        aria-describedby={textId}
        className={`rounded text-xl font-semibold ${FOCUS}`}
      >
        Something went wrong
      </h1>
      <p id={textId} className="max-w-md text-sm text-slate-300">
        This page didn&apos;t load properly. Please try again. If it keeps happening, come back in a few minutes.
      </p>
      <div className="mt-3 flex w-full max-w-md flex-col justify-center gap-3 sm:flex-row">
        <button
          type="button"
          onClick={() => {
            if (!pending) onRetry();
          }}
          aria-disabled={pending || undefined}
          className={`${ACTION} bg-purple-600 text-white hover:bg-purple-500`}
        >
          {pending ? "Trying again..." : "Try again"}
        </button>
        {/* A full page load, so it works even when Home itself failed. */}
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
        <a href="/" className={`${ACTION} border border-white/[0.15] text-slate-200 hover:bg-white/[0.06]`}>
          Go to home
        </a>
      </div>
    </main>
  );
}
