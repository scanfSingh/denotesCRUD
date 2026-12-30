"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { MessageBox, PRIMARY_BUTTON, Spinner, TRY_AGAIN, UNREACHABLE } from "@/app/login/InboxScreen";

/** Heading of a screen that replaces another one: it takes focus when it appears. */
export function ScreenHeading({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLHeadingElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <h1
      ref={ref}
      tabIndex={-1}
      className="mt-6 text-center text-3xl font-extrabold text-gray-900 dark:text-white focus:outline-none"
    >
      {children}
    </h1>
  );
}

export function LinkLoading() {
  return (
    <p role="status" className="flex items-center justify-center gap-2 text-sm text-gray-700 dark:text-gray-300">
      <Spinner className="h-4 w-4" />
      Checking your link...
    </p>
  );
}

export function LinkCheckFailed({ unreachable, onRetry }: { unreachable: boolean; onRetry(): void }) {
  return (
    <div className="max-w-md w-full space-y-6">
      <ScreenHeading>We couldn&apos;t check your link</ScreenHeading>
      <MessageBox tone="error" text={unreachable ? UNREACHABLE : TRY_AGAIN} />
      <button type="button" onClick={onRetry} className={PRIMARY_BUTTON}>
        Try again
      </button>
    </div>
  );
}
