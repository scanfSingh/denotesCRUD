"use client";

import type { TopicsMode } from "@/lib/topics/mode";

interface TopicsModeToggleProps {
  mode: TopicsMode;
  onChange: (mode: TopicsMode) => void;
}

const OPTIONS: { value: TopicsMode; label: string }[] = [
  { value: "view", label: "Read-only" },
  { value: "edit", label: "Edit" },
];

export default function TopicsModeToggle({ mode, onChange }: TopicsModeToggleProps) {
  return (
    <div className="flex items-center gap-3">
      <div
        role="group"
        aria-label="Topics mode"
        className="inline-flex rounded-lg bg-gray-100 dark:bg-gray-700 p-1"
      >
        {OPTIONS.map((option) => {
          const active = mode === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${
                active
                  ? "bg-white dark:bg-gray-900 text-indigo-700 dark:text-indigo-300 shadow-sm"
                  : "text-gray-600 dark:text-gray-400 hover:text-gray-900 dark:hover:text-white"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
      {mode === "view" && (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          Browse only. Switch to Edit to make changes.
        </p>
      )}
    </div>
  );
}
