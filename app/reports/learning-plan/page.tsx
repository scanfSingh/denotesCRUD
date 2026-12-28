import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadLearningPlan } from "@/lib/export/data";
import { requireReportUser } from "../gate";
import ReportShell, { BulletList, formatReportDate, ReportSection } from "../ReportShell";

export const metadata: Metadata = { title: "Learning plan" };

export default async function LearningPlanReportPage() {
  const { userId, flags } = await requireReportUser();
  if (!flags.interview?.learningPlan) notFound();
  const plan = await loadLearningPlan(userId);
  if (!plan) notFound();
  return (
    <ReportShell title="Learning plan" meta={`Updated ${formatReportDate(plan.generatedAt)}`}>
      <p className="mt-6 whitespace-pre-wrap">{plan.overallSummary}</p>
      {plan.topics.map((t, i) => (
        <ReportSection key={i} title={t.topic}>
          <p className="text-gray-600">
            Priority: {t.priority}
            {t.done ? " (done)" : ""}
          </p>
          <p className="mb-1">{t.reason}</p>
          <BulletList items={t.steps} />
        </ReportSection>
      ))}
    </ReportShell>
  );
}
