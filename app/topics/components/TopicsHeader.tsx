"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import type { TopicStats } from "@/lib/topics/stats";
import { FOCUS_RING } from "./styles";

interface TopicsHeaderProps {
  stats: TopicStats;
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  /** The Read/Edit toggle, supplied by the workspace. */
  modeToggle?: ReactNode;
  /** Edit-only actions such as Share and New topic. */
  actions?: ReactNode;
}

export default function TopicsHeader({
  stats,
  searchQuery,
  onSearchQueryChange,
  modeToggle,
  actions,
}: TopicsHeaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isMac, setIsMac] = useState(false);

  useEffect(() => {
    setIsMac(/mac|iphone|ipad/i.test(navigator.platform || navigator.userAgent || ""));
  }, []);

  // Cmd/Ctrl+K focuses the search. Ignored inside the rich text editor so its own shortcuts keep working.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key.toLowerCase() !== "k" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
      const target = e.target as HTMLElement | null;
      if (target?.isContentEditable) return;
      e.preventDefault();
      inputRef.current?.focus();
      inputRef.current?.select();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  const chips = [
    `${stats.subjects} ${stats.subjects === 1 ? "subject" : "subjects"}`,
    `${stats.topics} ${stats.topics === 1 ? "topic" : "topics"}`,
    `${stats.root} root`,
    `${stats.linked} linked`,
  ];

  return (
    <header className="sticky top-16 z-40 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 md:px-6 md:min-h-16">
        <div className="order-1 flex items-baseline gap-3">
          <h1 className="text-xl font-bold text-gray-900 dark:text-white">Topics</h1>
          <ul aria-label="Topic statistics" className="hidden md:flex flex-wrap gap-1.5">
            {chips.map((chip) => (
              <li
                key={chip}
                className="rounded-full bg-indigo-50 dark:bg-indigo-900/30 px-2 py-1 text-xs font-medium text-indigo-700 dark:text-indigo-300"
              >
                {chip}
              </li>
            ))}
          </ul>
        </div>

        <div className="order-3 md:order-2 relative w-full md:w-auto md:flex-1 md:max-w-lg md:mx-auto">
          <label htmlFor="topics-search" className="sr-only">
            Search topics
          </label>
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-500 dark:text-gray-400"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
          </svg>
          <input
            ref={inputRef}
            id="topics-search"
            type="search"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            placeholder="Search topics"
            className={`w-full min-h-11 md:min-h-10 rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 pl-9 pr-20 text-sm text-gray-900 dark:text-white placeholder:text-gray-500 dark:placeholder:text-gray-400 [&::-webkit-search-cancel-button]:hidden ${FOCUS_RING}`}
          />
          <div className="absolute right-2 top-1/2 flex -translate-y-1/2 items-center gap-1">
            {searchQuery && (
              <button
                type="button"
                aria-label="Clear search"
                onClick={() => {
                  onSearchQueryChange("");
                  inputRef.current?.focus();
                }}
                className={`flex h-8 w-8 items-center justify-center rounded-md text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-700 ${FOCUS_RING}`}
              >
                <span aria-hidden="true">✕</span>
              </button>
            )}
            <kbd className="hidden md:inline rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-800 px-1.5 py-0.5 text-[11px] text-gray-600 dark:text-gray-300">
              {isMac ? "⌘K" : "Ctrl K"}
            </kbd>
          </div>
        </div>

        <div className="order-2 md:order-3 ml-auto md:ml-0 flex flex-wrap items-center gap-2">
          {modeToggle}
          {actions}
        </div>
      </div>
    </header>
  );
}
