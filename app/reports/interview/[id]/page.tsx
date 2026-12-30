import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadInterview } from "@/lib/export/data";
import { answerResult } from "@/lib/interview/answerResult";
import { MESSAGES, verdictNote } from "@/lib/interview/messages";
import { withAnswerScores } from "@/lib/interview/reportScores";
import { formatRoundModeLabel, parseMode, parseRound } from "@/lib/interview/rounds";
import { requireReportUser } from "../../gate";
import ReportShell, { BulletList, formatReportDate, ReportSection } from "../../ReportShell";

type Props = { params: Promise<{ id: string }> };

async function load({ params }: Props) {
  const { userId, flags } = await requireReportUser();
  if (!flags.interview?.enabled) notFound();
  const session = await loadInterview(userId, (await params).id);
  if (!session?.feedback) notFound();
  return { userId, session, feedback: session.feedback, flags };
}

/** The page title is the suggested PDF file name. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { session } = await load(props);
  return { title: `Interview report - ${session.role} - ${formatReportDate(session.createdAt)}` };
}

export default async function InterviewReportPage(props: Props) {
  const { userId, session, feedback, flags } = await load(props);
  const { turns, scores } = await withAnswerScores(userId, session.id, session.turns);
  const note = verdictNote(session, Boolean(flags.interview.progressTracking && flags.interview.jobReadyVerdict));
  const meta = [
    formatReportDate(session.createdAt),
    flags.interview.roundsPractice ? formatRoundModeLabel(parseRound(session.round), parseMode(session.mode)) : "",
    session.difficulty,
    `${session.durationMinutes} min`,
    `score ${feedback.score}/10`,
  ];
  return (
    <ReportShell title={`Interview report: ${session.role}`} meta={meta.filter(Boolean).join(" · ")}>
      {note && <p className="mt-4">{note}</p>}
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
        {scores === "unavailable" && <p className="mb-3">{MESSAGES.scoresUnavailable}</p>}
        <ol className="space-y-3">
          {turns.map((turn, i) => {
            const { line, tip } = answerResult(turn, scores, false);
            return (
              <li key={i} className="whitespace-pre-wrap">
                <p className="font-medium">Q: {turn.question}</p>
                {turn.answer?.trim() && <p>A: {turn.answer}</p>}
                {line && (
                  <p className={line.kind === "missing" ? "break-before-avoid text-gray-700" : "font-medium break-before-avoid"}>
                    {line.text}
                  </p>
                )}
                {tip && <p className="break-before-avoid">Tip: {tip}</p>}
              </li>
            );
          })}
        </ol>
      </ReportSection>
    </ReportShell>
  );
}
