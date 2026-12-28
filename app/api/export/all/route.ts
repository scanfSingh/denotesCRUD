import { allDataEntries } from "@/lib/export/allData";
import { assertWithinSizeLimit, loadAllData } from "@/lib/export/data";
import { handleExport, zipResponse } from "@/lib/export/guard";
import { zipStream } from "@/lib/export/zip";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  return handleExport(request, "bulk", async (userId) => {
    const data = await loadAllData(userId);
    assertWithinSizeLimit(data);
    const day = new Date().toISOString().slice(0, 10);
    return zipResponse(`denotes-data-${day}.zip`, zipStream(allDataEntries(data)));
  });
}
