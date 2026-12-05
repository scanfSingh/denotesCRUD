"use client";

import { useEffect, useState } from "react";
import { getPracticeReminderPref, setPracticeReminderPref } from "@/app/daily-practice-actions";
import { useFeatureFlags } from "@/app/components/FeatureFlagsProvider";

export default function PracticeReminderToggle() {
  const flags = useFeatureFlags();
  const on = Boolean(flags.dailyPractice?.enabled) && Boolean(flags.dailyPractice?.reminders);
  const [enabled, setEnabled] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!on) return;
    let cancelled = false;
    getPracticeReminderPref()
      .then((p) => {
        if (!cancelled) setEnabled(p.enabled);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [on]);

  if (!on) return null;

  const toggle = async () => {
    const next = !enabled;
    setError(null);
    setEnabled(next);
    try {
      const res = await setPracticeReminderPref(next);
      if (!res?.success) throw new Error("failed");
    } catch {
      setEnabled(!next);
      setError("Could not save your choice. Please try again.");
    }
  };

  return (
    <div className="mt-6 bg-white dark:bg-gray-800 mono:bg-white rounded-2xl shadow-xl border border-gray-200 dark:border-gray-700 mono:border-black p-6">
      <div className="flex items-center justify-between gap-4">
        <div>
          <h2 id="practice-reminders-label" className="text-lg font-semibold text-gray-900 dark:text-white mono:text-black">
            Daily practice reminders
          </h2>
          <p className="text-sm text-gray-700 dark:text-gray-300 mono:text-black">
            An evening email when you have not answered today&apos;s question.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={enabled}
          aria-labelledby="practice-reminders-label"
          disabled={!loaded}
          onClick={toggle}
          className={`relative inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center rounded-full px-1 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 disabled:opacity-50 ${
            enabled ? "bg-indigo-600 mono:bg-black" : "bg-gray-400 mono:bg-gray-500"
          }`}
        >
          <span
            aria-hidden="true"
            className={`block h-6 w-6 rounded-full bg-white transition-transform ${enabled ? "translate-x-5" : "translate-x-0"}`}
          />
          <span className="w-4" aria-hidden="true" />
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-2 text-sm text-red-700 dark:text-red-300 mono:text-black">
          {error}
        </p>
      )}
    </div>
  );
}
