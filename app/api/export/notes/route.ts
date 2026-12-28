import { assertWithinSizeLimit, loadLibrary } from "@/lib/export/data";
import { handleExport, zipResponse } from "@/lib/export/guard";
import { libraryEntries } from "@/lib/export/paths";
import { zipStream } from "@/lib/export/zip";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  return handleExport(request, "bulk", async (userId) => {
    const library = await loadLibrary(userId);
    assertWithinSizeLimit(library);
    const day = new Date().toISOString().slice(0, 10);
    return zipResponse(`denotes-notes-${day}.zip`, zipStream(libraryEntries(library)));
  });
}
