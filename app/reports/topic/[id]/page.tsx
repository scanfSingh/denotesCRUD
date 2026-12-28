import type { Metadata } from "next";
import { notFound } from "next/navigation";
import SafeHtml from "@/app/components/SafeHtml";
import { loadTopic } from "@/lib/export/data";
import { topicIndex } from "@/lib/export/paths";
import { sanitizeHtml } from "@/lib/security/sanitizeHtml";
import { requireReportUser } from "../../gate";
import ReportShell, { formatReportDate } from "../../ReportShell";

type Props = { params: Promise<{ id: string }> };

async function load({ params }: Props) {
  const { userId } = await requireReportUser();
  const data = await loadTopic(userId, (await params).id);
  if (!data) notFound();
  return data;
}

/** The page title is the suggested PDF file name. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  const { topic } = await load(props);
  return { title: topic.title || "Untitled" };
}

export default async function TopicReportPage(props: Props) {
  const { topic, topics, subjects } = await load(props);
  const place = topicIndex(topics, subjects).meta(topic);
  const created = formatReportDate(topic.createdAt);
  const updated = formatReportDate(topic.updatedAt);
  const meta = [place.subject, place.topicPath.join(" / "), created && `created ${created}`, updated && `updated ${updated}`];
  const clean = sanitizeHtml(topic.description).trim();
  return (
    <ReportShell title={topic.title || "Untitled"} meta={meta.filter(Boolean).join(" · ")}>
      {clean && clean !== "<p></p>" ? (
        <SafeHtml className="report-rich-text prose mt-6 max-w-none" html={clean} />
      ) : (
        <p className="mt-6 italic text-gray-600">No description</p>
      )}
    </ReportShell>
  );
}
