import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { isReportCardEnabled } from "@/lib/reportCard/enabled";
import { getMyReportCard } from "@/lib/reportCard/store";
import { requireReportUser } from "../gate";
import ReportShell, { BulletList, formatReportDate, ReportSection } from "../ReportShell";

export const metadata: Metadata = { title: "Report card" };

export default async function ReportCardReportPage() {
  const { userId } = await requireReportUser();
  if (!(await isReportCardEnabled())) notFound();
  const card = await getMyReportCard(userId);
  if (!card?.active) notFound();
  return (
    <ReportShell
      title={`Report card: ${card.displayName}`}
      meta={`${card.role}, ready for ${card.difficulty} roles · Verified ${formatReportDate(card.verifiedAt)}`}
    >
      <p className="mt-6 text-3xl font-bold">{card.displayAverage} / 10 interview score</p>
      <p>
        {card.interviewsCount} mock interviews completed, {card.questionsCount} questions answered.
      </p>
      {card.openToWork && <p>Open to work{card.openToWorkNote ? ` - ${card.openToWorkNote}` : ""}</p>}
      {card.linkedinUrl && <p>LinkedIn: {card.linkedinUrl}</p>}
      {card.skills.length > 0 && (
        <ReportSection title="Skills proven in interviews">
          <BulletList items={card.skills.map((s) => `${s.topic}: ${s.level}`)} />
        </ReportSection>
      )}
      <ReportSection title="Interview record">
        <BulletList items={card.scores.map((s) => `${formatReportDate(s.completedAt)}: ${s.score}/10`)} />
      </ReportSection>
    </ReportShell>
  );
}
