import { redirect } from "next/navigation";
import { buildTopicsHref } from "@/lib/topics/mode";

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/**
 * Legacy route: shared topics now live in Topics ("Shared with me"). Kept unconditional so old
 * bookmarks and already-sent emails never 404. Only a 24-hex topicId is forwarded.
 */
export default async function SharedTopicsRedirect({
  searchParams,
}: {
  searchParams: Promise<{ topicId?: string | string[] }>;
}) {
  const { topicId } = await searchParams;
  const id = Array.isArray(topicId) ? topicId[0] : topicId;
  redirect(
    buildTopicsHref({
      mode: "view",
      shared: true,
      topicId: id && OBJECT_ID.test(id) ? id : undefined,
    })
  );
}
