"use client";

import Link from "next/link";
import { useState, type Dispatch, type SetStateAction } from "react";
import { toggleTask, type Task } from "@/app/actions";
import { useFeatureFlags } from "../FeatureFlagsProvider";
import type { SourceStatus } from "./useHomeData";

const MAX_VISIBLE = 4;

interface Props {
  tasks: { status: SourceStatus; data: Task[] };
  setTasks: Dispatch<SetStateAction<Task[]>>;
  onRetry: () => void;
}

const linkCls =
  "text-[13px] font-medium text-indigo-300 hover:text-indigo-200 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";

export default function OpenTasksCard({ tasks, setTasks, onRetry }: Props) {
  const flags = useFeatureFlags();
  const [failure, setFailure] = useState<string | null>(null);
  const [ticked, setTicked] = useState<Set<string>>(() => new Set());
  if (!flags.notes?.tasks) return null;

  // Toggling is optimistic. The task stays in the shared list (so its position
  // survives a rollback) and flips `completed`, which moves the tile counts at
  // once. Ticked tasks are remembered in `ticked` so they stay in this card,
  // shown checked, until the page is left or refreshed.
  const setCompleted = (id: string, completed: boolean) =>
    setTasks((prev) => prev.map((t) => (t._id === id ? { ...t, completed } : t)));

  const toggle = async (task: Task) => {
    const id = task._id as string;
    const was = task.completed;
    setFailure(null);
    if (!was) setTicked((prev) => new Set(prev).add(id));
    setCompleted(id, !was);
    try {
      // toggleTask(id, current) flips the stored value (see app/crud/page.tsx),
      // so it is passed the task's current state.
      const result = await toggleTask(id, was);
      if (!result?.success) throw new Error(result?.error ?? "failed");
    } catch {
      setCompleted(id, was);
      setFailure(`Couldn't ${was ? "reopen" : "complete"} "${task.title}". Please try again.`);
    }
  };

  const listed = tasks.data.filter((t) => t._id && (!t.completed || ticked.has(t._id)));
  const visible = listed.slice(0, MAX_VISIBLE);
  const more = listed.length - visible.length;

  return (
    <section
      aria-labelledby="home-open-tasks"
      className="rounded-2xl border border-slate-800 bg-slate-900 px-3.5 sm:px-5 py-3 sm:py-4 flex flex-col gap-1"
    >
      <div className="flex items-center mb-1.5">
        <h2 id="home-open-tasks" className="text-[15px] sm:text-base font-semibold text-slate-50">
          Open tasks
        </h2>
        <Link href="/crud" className={`ml-auto ${linkCls}`}>
          All tasks
        </Link>
      </div>

      {failure && (
        <p role="alert" className="mb-1 text-xs text-red-300">
          {failure}
        </p>
      )}

      {tasks.status === "loading" && (
        <div data-testid="tasks-skeleton" aria-busy="true" className="space-y-3 py-2 animate-pulse motion-reduce:animate-none">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-4 rounded bg-white/[0.06]" />
          ))}
          <span className="sr-only">Loading tasks</span>
        </div>
      )}

      {tasks.status === "error" && (
        <div role="alert" className="flex flex-wrap items-center gap-3 py-2 text-sm text-red-300">
          <span>Couldn&apos;t load your tasks.</span>
          <button
            type="button"
            onClick={onRetry}
            className="min-h-11 rounded-lg border border-indigo-400/40 px-3 text-xs font-medium text-indigo-200 hover:bg-indigo-500/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            Retry
          </button>
        </div>
      )}

      {tasks.status === "ready" && listed.length === 0 && (
        <p className="py-2 text-sm text-slate-300">All caught up. No open tasks.</p>
      )}

      {tasks.status === "ready" && visible.length > 0 && (
        <ul>
          {visible.map((t) => (
            <li key={t._id}>
              <label className="flex items-center gap-3 min-h-11 sm:min-h-10 text-sm text-slate-200 cursor-pointer">
                <input
                  type="checkbox"
                  checked={t.completed}
                  onChange={() => toggle(t)}
                  className="w-5 h-5 sm:w-[18px] sm:h-[18px] accent-indigo-500 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
                />
                <span className={`min-w-0 break-words ${t.completed ? "line-through text-slate-400" : ""}`}>{t.title}</span>
              </label>
            </li>
          ))}
        </ul>
      )}

      {tasks.status === "ready" && more > 0 && (
        <Link href="/crud" className="mt-1 inline-flex items-center min-h-11 sm:min-h-0 text-[13px] text-slate-300 hover:text-slate-50 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400">
          + {more} more
        </Link>
      )}
    </section>
  );
}
