import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadNote } from "@/lib/export/data";
import { topicIndex } from "@/lib/export/paths";
import { requireReportUser } from "../../gate";
import ReportShell, { formatReportDate, ReportSection } from "../../ReportShell";

type Props = { params: Promise<{ id: string }> };

async function load({ params }: Props) {
  const { userId } = await requireReportUser();
  const data = await loadNote(userId, (await params).id);
  if (!data) notFound();
  return data;
}

/** The page title is the suggested PDF file name. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { note } = await load(props);
  return { title: note.title || "Untitled" };
}

export default async function NoteReportPage(props: Props) {
  const { note, topics, subjects } = await load(props);
  const index = topicIndex(topics, subjects);
  const topic = note.topicId ? index.byId.get(note.topicId.toLowerCase()) : undefined;
  const place = topic ? index.meta(topic) : undefined;
  const created = formatReportDate(note.createdAt);
  const updated = formatReportDate(note.updatedAt);
  const meta = [place?.subject, place?.topicPath.join(" / "), created && `created ${created}`, updated && `updated ${updated}`];
  // Plain text only: React escapes it, so typed HTML or Markdown prints as typed.
  const sections: [title: string, text: string | undefined][] = [
    ["Summary", note.summary],
    ["Content", note.content],
    ["Transcription", note.transcription],
  ];
  return (
    <ReportShell title={note.title || "Untitled"} meta={meta.filter(Boolean).join(" · ")}>
      {sections.map(
        ([title, text]) =>
          text && (
            <ReportSection key={title} title={title}>
              <p className="whitespace-pre-wrap">{text}</p>
            </ReportSection>
          ),
      )}
    </ReportShell>
  );
}
