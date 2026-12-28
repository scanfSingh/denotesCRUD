import { loadNote } from "@/lib/export/data";
import { handleExport, markdownResponse, notFoundResponse } from "@/lib/export/guard";
import { renderNote } from "@/lib/export/markdown";
import { safeName, topicIndex } from "@/lib/export/paths";

export const runtime = "nodejs";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  return handleExport(request, "one", async (userId) => {
    const data = await loadNote(userId, (await params).id);
    if (!data) return notFoundResponse();
    const index = topicIndex(data.topics, data.subjects);
    const topic = data.note.topicId ? index.byId.get(data.note.topicId.toLowerCase()) : undefined;
    return markdownResponse(`${safeName(data.note.title)}.md`, renderNote(data.note, topic ? index.meta(topic) : {}));
  });
}
