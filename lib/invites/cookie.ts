import { cookies } from "next/headers";
import { isValidTokenFormat } from "./token";

export const INVITE_COOKIE = "denotes_invite";

export function inviteCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 3600,
  };
}

/** Returns a well-formed token or null; never throws. */
export async function readInviteCookie(): Promise<string | null> {
  try {
    const store = await cookies();
    const value = store.get(INVITE_COOKIE)?.value;
    return isValidTokenFormat(value) ? value : null;
  } catch {
    return null;
  }
}

export async function clearInviteCookie(): Promise<void> {
  try {
    const store = await cookies();
    store.delete(INVITE_COOKIE);
  } catch {
    // Cookies may be read-only in this context; the token is single-purpose and expires in 1h.
  }
}
