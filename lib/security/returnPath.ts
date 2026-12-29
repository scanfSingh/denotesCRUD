/** Query parameter of /login that carries the page to open after sign-in. */
export const RETURN_PARAM = "next";

const FALLBACK = "/";
const MAX_LENGTH = 512;
const BASE = "http://app.invalid";
const BACKSLASH_OR_CONTROL = /[\\\u0000-\u001f\u007f-\u009f]/;

/** Normalised in-app path with its query and hash, or "/" when not accepted. */
export function safeReturnPath(value: string | null | undefined): string {
  if (typeof value !== "string" || value.length > MAX_LENGTH || !value.startsWith("/")) return FALLBACK;
  if (BACKSLASH_OR_CONTROL.test(value)) return FALLBACK;
  try {
    const url = new URL(value, BASE);
    if (url.origin !== BASE) return FALLBACK;
    const path = decodeURIComponent(url.pathname);
    if (path.startsWith("//") || BACKSLASH_OR_CONTROL.test(path)) return FALLBACK;
    if (["api", "login"].includes(path.split("/")[1].toLowerCase())) return FALLBACK;
    return url.pathname + url.search + url.hash;
  } catch {
    return FALLBACK;
  }
}
