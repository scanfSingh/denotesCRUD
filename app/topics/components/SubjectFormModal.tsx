"use client";

import { useEffect, useId, type FormEvent } from "react";
import { BTN_PRIMARY, BTN_SECONDARY, FOCUS_RING, INPUT_CLASS } from "./styles";

export const SUBJECT_COLORS = [
  "#6366f1", // Indigo
  "#8b5cf6", // Violet
  "#ec4899", // Pink
  "#ef4444", // Red
  "#f97316", // Orange
  "#eab308", // Yellow
  "#22c55e", // Green
  "#14b8a6", // Teal
  "#06b6d4", // Cyan
  "#3b82f6", // Blue
];

const COLOR_NAMES = ["Indigo", "Violet", "Pink", "Red", "Orange", "Yellow", "Green", "Teal", "Cyan", "Blue"];

export interface SubjectFormData {
  title: string;
  description: string;
  color: string;
}

interface SubjectFormModalProps {
  isEditing: boolean;
  formData: SubjectFormData;
  onChange: (next: SubjectFormData) => void;
  onSubmit: (e: FormEvent) => void;
  onCancel: () => void;
}

export default function SubjectFormModal({ isEditing, formData, onChange, onSubmit, onCancel }: SubjectFormModalProps) {
  const uid = useId();

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCancel();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [onCancel]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={`${uid}-heading`}
        className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white dark:bg-gray-800 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-gray-200 dark:border-gray-700 p-4 md:p-6">
          <h2 id={`${uid}-heading`} className="text-xl font-bold text-gray-900 dark:text-white">
            {isEditing ? "Edit Subject" : "Create New Subject"}
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onCancel}
            className={`flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 ${FOCUS_RING}`}
          >
            <svg aria-hidden="true" className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>

        <form onSubmit={onSubmit} className="space-y-5 p-4 md:p-6">
          <div>
            <label htmlFor={`${uid}-title`} className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Subject Title *
            </label>
            <input
              id={`${uid}-title`}
              type="text"
              value={formData.title}
              onChange={(e) => onChange({ ...formData, title: e.target.value })}
              className={INPUT_CLASS}
              placeholder="Enter subject title"
              required
              autoFocus
            />
          </div>

          <div>
            <label htmlFor={`${uid}-desc`} className="mb-1.5 block text-sm font-medium text-gray-700 dark:text-gray-300">
              Description (Optional)
            </label>
            <textarea
              id={`${uid}-desc`}
              value={formData.description}
              onChange={(e) => onChange({ ...formData, description: e.target.value })}
              rows={3}
              className={INPUT_CLASS}
              placeholder="Enter subject description..."
            />
          </div>

          <div role="group" aria-labelledby={`${uid}-color`}>
            <p id={`${uid}-color`} className="mb-1.5 text-sm font-medium text-gray-700 dark:text-gray-300">
              Color
            </p>
            <div className="flex flex-wrap gap-2">
              {SUBJECT_COLORS.map((color, i) => (
                <button
                  key={color}
                  type="button"
                  aria-label={`Color ${COLOR_NAMES[i]}`}
                  aria-pressed={formData.color === color}
                  onClick={() => onChange({ ...formData, color })}
                  className={`h-11 w-11 rounded-lg transition-transform md:h-8 md:w-8 ${FOCUS_RING} ${
                    formData.color === color ? "ring-2 ring-gray-500 ring-offset-2 dark:ring-gray-300 dark:ring-offset-gray-800" : "hover:scale-110"
                  }`}
                  style={{ backgroundColor: color }}
                />
              ))}
            </div>
          </div>

          <div className="flex gap-3 pt-2">
            <button type="button" onClick={onCancel} className={`${BTN_SECONDARY} flex-1`}>
              Cancel
            </button>
            <button type="submit" className={`${BTN_PRIMARY} flex-1`}>
              {isEditing ? "Update Subject" : "Create Subject"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
