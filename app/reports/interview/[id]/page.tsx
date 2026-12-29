import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadInterview } from "@/lib/export/data";
import { MESSAGES } from "@/lib/interview/messages";
import { formatRoundModeLabel, parseMode, parseRound } from "@/lib/interview/rounds";
import { requireReportUser } from "../../gate";
import ReportShell, { BulletList, formatReportDate, ReportSection } from "../../ReportShell";

type Props = { params: Promise<{ id: string }> };

async function load({ params }: Props) {
  const { userId, flags } = await requireReportUser();
  if (!flags.interview?.enabled) notFound();
  const session = await loadInterview(userId, (await params).id);
  if (!session?.feedback) notFound();
  return { session, feedback: session.feedback, flags };
}

/** The page title is the suggested PDF file name. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { session } = await load(props);
  return { title: `Interview report - ${session.role} - ${formatReportDate(session.createdAt)}` };
}

export default async function InterviewReportPage(props: Props) {
  const { session, feedback, flags } = await load(props);
  const meta = [
    formatReportDate(session.createdAt),
    flags.interview.roundsPractice ? formatRoundModeLabel(parseRound(session.round), parseMode(session.mode)) : "",
    session.difficulty,
    `${session.durationMinutes} min`,
    `score ${feedback.score}/10`,
  ];
  return (
    <ReportShell title={`Interview report: ${session.role}`} meta={meta.filter(Boolean).join(" · ")}>
      {session.excludedFromVerdict && <p className="mt-4">{MESSAGES.notCounted}</p>}
      <ReportSection title="Summary">
        <p className="whitespace-pre-wrap">{feedback.summary}</p>
      </ReportSection>
      {feedback.strengths.length > 0 && (
        <ReportSection title="Strengths">
          <BulletList items={feedback.strengths} />
        </ReportSection>
      )}
      {feedback.improvements.length > 0 && (
        <ReportSection title="To improve">
          <BulletList items={feedback.improvements} />
        </ReportSection>
      )}
      <ReportSection title="Transcript">
        <ol className="space-y-3">
          {session.turns.map((turn, i) => (
            <li key={i} className="whitespace-pre-wrap">
              <p className="font-medium">Q: {turn.question}</p>
              {turn.answer && <p>A: {turn.answer}</p>}
            </li>
          ))}
        </ol>
      </ReportSection>
    </ReportShell>
  );
}
