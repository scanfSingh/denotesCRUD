"use client";

import type { TopicsMode } from "@/lib/topics/mode";
import { FOCUS_RING } from "./components/styles";

interface TopicsModeToggleProps {
  mode: TopicsMode;
  onChange: (mode: TopicsMode) => void;
}

// The visible text is "Read"; the accessible name stays "Read-only" (the visible text is its prefix).
const OPTIONS: { value: TopicsMode; label: string; name: string }[] = [
  { value: "view", label: "Read", name: "Read-only" },
  { value: "edit", label: "Edit", name: "Edit" },
];

export default function TopicsModeToggle({ mode, onChange }: TopicsModeToggleProps) {
  return (
    <div
      role="group"
      aria-label="Topics mode"
      className="inline-flex rounded-lg bg-gray-100 dark:bg-gray-700 p-0.5"
    >
      {OPTIONS.map((option) => {
        const active = mode === option.value;
        return (
          <button
            key={option.value}
            type="button"
            aria-label={option.name}
            aria-pressed={active}
            onClick={() => onChange(option.value)}
            className={`min-h-11 min-w-11 md:min-h-9 md:min-w-0 px-3.5 rounded-md text-sm transition-colors ${FOCUS_RING} ${
              active
                ? "bg-white dark:bg-gray-900 font-semibold text-indigo-700 dark:text-indigo-300 shadow-sm"
                : "font-medium text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
            }`}
          >
            {option.label}
          </button>
        );
      })}
    </div>
  );
}
