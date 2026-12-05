import { consumeAuthLimit, hashKey } from "@/lib/security/authRateLimit";

const WINDOW_MS = 60_000;
const PAGE_LIMIT = 60;
const IMAGE_LIMIT = 120;

/** First hop of x-forwarded-for, else x-real-ip, else "unknown". */
export function getRequestIp(headers: { get(name: string): string | null }): string {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || headers.get("x-real-ip")?.trim() || "unknown";
}

/** Fails closed (see consumeAuthLimit). The raw IP is only ever hashed. */
export async function limitReportCardPage(ip: string): Promise<boolean> {
  return (await consumeAuthLimit(`reportcard:page:${hashKey(ip)}`, PAGE_LIMIT, WINDOW_MS)).allowed;
}

export async function limitReportCardImage(ip: string): Promise<boolean> {
  return (await consumeAuthLimit(`reportcard:og:${hashKey(ip)}`, IMAGE_LIMIT, WINDOW_MS)).allowed;
}
