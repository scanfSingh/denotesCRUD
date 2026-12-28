/** Shared request checks and response headers for /api/export/*. */
import { auth } from "@/lib/auth";
import { logError } from "@/lib/logger";
import { consumeAuthLimit, hashKey } from "@/lib/security/authRateLimit";
import { ExportTooLargeError, isValidId } from "./data";
import { isDownloadsEnabled } from "./enabled";
import { stripLoneSurrogates } from "./paths";

export type ExportKind = "one" | "bulk";

export const EXPORT_LIMITS: Record<ExportKind, { limit: number; windowMs: number }> = {
  one: { limit: 60, windowMs: 10 * 60_000 },
  bulk: { limit: 5, windowMs: 60 * 60_000 },
};

export function exportError(status: number, error: string, headers: Record<string, string> = {}): Response {
  return Response.json({ error }, { status, headers: { "Cache-Control": "private, no-store", ...headers } });
}

export const notFoundResponse = () => exportError(404, "Not found");

function attachmentHeaders(filename: string, contentType: string): Record<string, string> {
  const ascii = filename.replace(/[^\x20-\x7e]|["\\]/g, "_");
  const utf8 = encodeURIComponent(stripLoneSurrogates(filename)).replace(
    /['()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`
  );
  return {
    "Content-Type": contentType,
    "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${utf8}`,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  };
}

export function markdownResponse(filename: string, body: string): Response {
  return new Response(body, { headers: attachmentHeaders(filename, "text/markdown; charset=utf-8") });
}

export function zipResponse(filename: string, body: ReadableStream<Uint8Array>): Response {
  return new Response(body, { headers: attachmentHeaders(filename, "application/zip") });
}

/**
 * Checks, in order: flag, session, cross-site, rate limit. Then runs `build`
 * with the session user id (the only source of identity).
 */
export async function handleExport(
  request: Request,
  kind: ExportKind,
  build: (userId: string) => Promise<Response>
): Promise<Response> {
  let userId: string | undefined;
  try {
    if (!(await isDownloadsEnabled())) return notFoundResponse();
    const session = await auth();
    userId = session?.user?.id as string | undefined;
    if (!isValidId(userId)) return exportError(401, "Please sign in to download.");
    if (request.headers.get("sec-fetch-site") === "cross-site") return exportError(403, "Forbidden");
    const { limit, windowMs } = EXPORT_LIMITS[kind];
    const result = await consumeAuthLimit(`export:${kind}:${hashKey(userId)}`, limit, windowMs);
    if (!result.allowed) {
      return exportError(429, "You have reached the download limit. Please try again later.", {
        "Retry-After": String(windowMs / 1000),
      });
    }
    return await build(userId);
  } catch (error) {
    if (error instanceof ExportTooLargeError) {
      return exportError(413, "Your data is too large to download in one file. Download items individually instead.");
    }
    logError("api/export", error, { userId, kind });
    return exportError(500, "The download failed. Please try again.");
  }
}
