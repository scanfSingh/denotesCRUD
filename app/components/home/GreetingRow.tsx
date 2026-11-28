"use client";

import Link from "next/link";
import { useFeatureFlags } from "../FeatureFlagsProvider";
import { getFirstName, getGreeting } from "@/lib/home/summary";

const focus =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950";
const base =
  "inline-flex items-center justify-center gap-2 h-12 sm:h-11 min-h-11 rounded-xl sm:rounded-[10px] px-4 text-sm transition-colors";
const primary = `${base} sm:px-[18px] bg-indigo-600 hover:bg-indigo-500 border border-white/20 shadow-lg shadow-indigo-950/40 font-semibold text-white ${focus}`;
const secondary = `${base} border border-slate-700 bg-slate-900 hover:bg-slate-800 font-medium text-slate-200 ${focus}`;

const icon = (d: string, extra?: React.ReactNode) => (
  <svg aria-hidden="true" className="hidden sm:block w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round">
    <path d={d} />
    {extra}
  </svg>
);

export default function GreetingRow({ name }: { name?: string | null }) {
  const flags = useFeatureFlags();
  const now = new Date();
  const first = getFirstName(name);
  const todayLabel = now.toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" });

  return (
    <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
      <div className="sm:flex-1 sm:basis-80">
        <p className="text-[13px] text-slate-400">{todayLabel}</p>
        <h1 className="mt-0.5 sm:mt-1 text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-50">
          {getGreeting(now)}
          {first ? `, ${first}` : ""}
        </h1>
      </div>

      <nav aria-label="Quick create" className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
        {flags.topics?.enabled && (
          <Link href="/topics?action=new" className={primary}>
            {icon("M12 5v14M5 12h14")}
            New topic
          </Link>
        )}
        {flags.notes?.tasks && (
          <Link href="/crud" className={secondary}>
            {icon("M8.5 12l2.5 2.5 4.5-5", <rect x="4" y="4" width="16" height="16" rx="3" />)}
            New task
          </Link>
        )}
        {flags.audioNotes?.enabled && (
          <Link href="/audio-notes" className={secondary}>
            {icon("M5 11a7 7 0 0014 0M12 18v3", <rect x="9" y="3" width="6" height="11" rx="3" />)}
            Record note
          </Link>
        )}
        {flags.interview?.enabled && (
          <Link href="/mock-interview" className={secondary}>
            {icon("M4 5h16v11H8l-4 4z")}
            Practice interview
          </Link>
        )}
      </nav>
    </div>
  );
}
