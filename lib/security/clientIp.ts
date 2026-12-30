/** The client's IP address: the first `x-forwarded-for` entry, or null when there is none. */
export function clientIp(headers: { get(name: string): string | null } | null | undefined): string | null {
  return headers?.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
}
