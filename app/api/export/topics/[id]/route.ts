import { loadTopic } from "@/lib/export/data";
import { handleExport, markdownResponse, notFoundResponse } from "@/lib/export/guard";
import { renderTopic } from "@/lib/export/markdown";
import { safeName, topicIndex } from "@/lib/export/paths";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleExport(request, "one", async (userId) => {
    const data = await loadTopic(userId, (await params).id);
    if (!data) return notFoundResponse();
    const meta = topicIndex(data.topics, data.subjects).meta(data.topic);
    return markdownResponse(`${safeName(data.topic.title)}.md`, renderTopic(data.topic, meta));
  });
}
