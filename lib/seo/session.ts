import { auth } from "@/lib/auth";

/**
 * Only for choosing which view of a public page to render (never for data access).
 * An error reading the session counts as signed out.
 */
export async function isSignedIn(): Promise<boolean> {
  try {
    return Boolean((await auth())?.user);
  } catch {
    return false;
  }
}
