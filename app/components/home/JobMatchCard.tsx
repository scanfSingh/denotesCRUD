"use client";

import Link from "next/link";
import { useFeatureFlags } from "../FeatureFlagsProvider";

/** Compact link card to /job-match, gated by jobMatch.enabled and navigation.jobMatch. */
export default function JobMatchCard() {
  const flags = useFeatureFlags();
  if (!flags.jobMatch?.enabled || !flags.navigation?.jobMatch) return null;
  return (
    <section
      aria-labelledby="home-job-match"
      className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900 px-3.5 py-3 sm:px-5 sm:py-4"
    >
      <h2 id="home-job-match" className="text-base font-bold text-white">
        Match a job description
      </h2>
      <p className="text-sm text-slate-300">Paste a job post to see your gaps and what to study next.</p>
      <Link
        href="/job-match"
        className="inline-flex min-h-11 items-center justify-center self-start rounded-lg border border-indigo-400 px-4 text-sm font-medium text-indigo-200 hover:bg-slate-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Open Job Match
      </Link>
    </section>
  );
}
