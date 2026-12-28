import JSZip from "jszip";
import type { ZipEntry } from "./paths";

/** Streams the archive with backpressure (Vercel caps non-streamed responses at about 4.5 MB). */
export function zipStream(entries: ZipEntry[]): ReadableStream<Uint8Array> {
  const zip = new JSZip();
  for (const entry of entries) {
    if (entry.content === undefined) zip.folder(entry.path.replace(/\/$/, ""));
    else zip.file(entry.path, entry.content);
  }
  const helper = zip.generateInternalStream<"uint8array">({
    type: "uint8array",
    compression: "DEFLATE",
    streamFiles: true,
  });
  return new ReadableStream<Uint8Array>({
    start(controller) {
      helper
        .on("data", (chunk) => {
          controller.enqueue(chunk);
          if ((controller.desiredSize ?? 1) <= 0) helper.pause();
        })
        .on("error", (error) => controller.error(error))
        .on("end", () => controller.close());
    },
    pull() {
      helper.resume();
    },
    cancel() {
      helper.pause();
    },
  });
}
