"use client";

import Link from "next/link";
import { BTN_SECONDARY, CARD, FOCUS_RING } from "./styles";

/** Loading block for the Shared source. Own topics are never blocked by it. */
export function SharedLoading() {
  return (
    <div role="status" className="flex flex-col items-center justify-center py-10">
      <div
        aria-hidden="true"
        className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-200 dark:border-indigo-900 border-t-indigo-600"
      />
      <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">Loading shared topics...</p>
    </div>
  );
}

/** Inline error with Retry, shown inside the Shared source only. */
export function SharedError({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      role="alert"
      className="flex flex-col items-start gap-3 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/30 p-3 text-sm text-red-800 dark:text-red-200"
    >
      <p>Could not load shared topics. Your own topics are not affected.</p>
      <button type="button" onClick={onRetry} className={BTN_SECONDARY}>
        Retry
      </button>
    </div>
  );
}

/** Empty state explaining how sharing works. */
export function SharedEmpty({ variant = "navigator" }: { variant?: "navigator" | "main" }) {
  return (
    <div className={variant === "main" ? `${CARD} px-6 py-16 text-center` : "py-8 text-center"}>
      <p className="text-sm font-medium text-gray-900 dark:text-white">Nothing has been shared with you yet</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-gray-600 dark:text-gray-400">
        When a friend shares topics with you, they show up here. Add friends, then ask them to share.
      </p>
      <Link
        href="/friends"
        className={`mt-3 inline-flex min-h-11 items-center rounded px-2 text-sm font-medium text-indigo-700 dark:text-indigo-300 hover:underline md:min-h-9 ${FOCUS_RING}`}
      >
        Go to Friends
      </Link>
    </div>
  );
}
