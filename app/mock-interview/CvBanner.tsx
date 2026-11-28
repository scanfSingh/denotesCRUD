"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useFeatureFlags } from "../components/FeatureFlagsProvider";

/**
 * Small reminder on the mock interview setup screen for users who dismissed
 * the home "Get job ready" prompt and have no CV stored. Needs no CV itself.
 */
export default function CvBanner() {
  const flags = useFeatureFlags();
  const on =
    Boolean(flags.interview?.enabled) && Boolean(flags.jobReady?.cvOnboarding) && Boolean(flags.topics?.enabled);
  const [show, setShow] = useState(false);

  useEffect(() => {
    if (!on) return;
    let cancelled = false;
    // Loaded on demand so the setup screen only pulls in the action when the feature is on.
    import("@/app/job-ready-actions")
      .then((mod) => mod.getJobReadyState())
      .then((view) => {
        if (!cancelled) setShow(view.enabled && view.aiConfigured && view.dismissed && !view.hasCv);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [on]);

  if (!on || !show) return null;
  return (
    <div className="mb-4 rounded-lg border border-indigo-500 bg-slate-900 px-4 py-3 text-sm text-slate-100 flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="font-medium">Get job ready: add your CV</span>
      <span className="text-slate-300">We&apos;ll turn it into study topics.</span>
      <Link
        href="/profile"
        className="ml-auto inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-indigo-300 hover:text-indigo-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
      >
        Open Profile CV section
      </Link>
    </div>
  );
}
