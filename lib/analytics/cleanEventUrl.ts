const LINK_PAGES = ["/reset-password", "/verify-email", "/api/auth/verify-email"];

/**
 * The page address to report to analytics. Pages opened from an emailed or invite link are reported
 * by path only. Null when the address cannot be read: the event is then dropped.
 */
export function cleanEventUrl(url: string): string | null {
  try {
    const { origin, pathname, searchParams } = new URL(url);
    const path = decodeURIComponent(pathname).toLowerCase().replace(/\/+$/, "");
    if (LINK_PAGES.includes(path)) return origin + path;
    if (path.startsWith("/invite/")) return `${origin}/invite/[token]`;
    const hasInvite = searchParams.has("invite") || searchParams.getAll("next").some((next) => next.includes("/invite/"));
    if (path === "/login" && hasInvite) return origin + path;
    return url;
  } catch {
    return null;
  }
}
