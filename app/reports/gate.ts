import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isValidId } from "@/lib/export/data";
import { resolvedFlags } from "@/lib/export/enabled";

/** Session check for every print view; also returns the resolved flags. */
export async function requireReportUser() {
  const flags = await resolvedFlags();
  const session = await auth();
  const userId = session?.user?.id as string | undefined;
  if (!isValidId(userId)) redirect("/login");
  return { userId, flags };
}
