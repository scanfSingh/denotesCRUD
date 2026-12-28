"use client";

import { useEffect, useState } from "react";
import DownloadButton from "../components/DownloadButton";
import ReportLink from "../components/ReportLink";
import { useFeatureFlags } from "../components/FeatureFlagsProvider";
import { getMyLearningPlan } from "../interview-learning-plan-actions";
import { getMyReportCardState } from "../report-card-actions";

export default function DownloadDataSection() {
  const flags = useFeatureFlags();
  const enabled = Boolean(flags.downloads?.enabled);
  const planOn = Boolean(flags.interview?.learningPlan);
  const [hasPlan, setHasPlan] = useState(false);
  const [hasCard, setHasCard] = useState(false);

  useEffect(() => {
    if (!enabled) return;
    if (planOn) {
      getMyLearningPlan()
        .then((v) => setHasPlan(Boolean(v.plan)))
        .catch(() => {});
    }
    getMyReportCardState()
      .then((v) => setHasCard(v.shared))
      .catch(() => {});
  }, [enabled, planOn]);

  if (!enabled) return null;

  return (
    <section
      aria-labelledby="your-data"
      className="mt-6 rounded-2xl border border-gray-200 dark:border-gray-700 mono:border-black bg-white dark:bg-gray-800 mono:bg-white p-6 shadow-xl"
    >
      <h2 id="your-data" className="text-lg font-semibold text-gray-900 dark:text-white mono:text-black">
        Your data
      </h2>
      <p className="mt-1 text-sm text-gray-600 dark:text-gray-400 mono:text-gray-700">
        Download a copy of what you have written and your results. Limited to 5 full downloads per hour.
      </p>
      <div className="mt-4 flex flex-wrap items-start gap-2">
        <DownloadButton url="/api/export/notes" label="Download all notes (.zip)" />
        <DownloadButton url="/api/export/all" label="Download all my data (.zip)" />
      </div>
      {((planOn && hasPlan) || hasCard) && (
        <>
          <h3 className="mt-4 text-sm font-medium text-gray-700 dark:text-gray-300 mono:text-black">Reports</h3>
          <div className="mt-2 flex flex-wrap gap-2">
            {planOn && hasPlan && <ReportLink href="/reports/learning-plan" label="Learning plan (PDF)" />}
            {hasCard && <ReportLink href="/reports/report-card" label="Report card (PDF)" />}
          </div>
        </>
      )}
    </section>
  );
}
