import { redirect } from "next/navigation";
import { featureFlags } from "@/lib/featureFlags";
import { buildTopicsHref } from "@/lib/topics/mode";

/** Legacy route: /topics-view now lives on /topics as the Read-only mode. */
export default async function TopicsViewRedirect({
  searchParams,
}: {
  searchParams: Promise<{ topicId?: string | string[] }>;
}) {
  const { topicId } = await searchParams;
  const id = Array.isArray(topicId) ? topicId[0] : topicId;
  if (!featureFlags.topics.viewPage) redirect(buildTopicsHref());
  redirect(buildTopicsHref({ mode: "view", topicId: id || undefined }));
}
