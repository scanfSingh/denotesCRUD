import { notFound, redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { isValidId } from "@/lib/export/data";
import { resolvedFlags } from "@/lib/export/enabled";

/** Flag then session check for every print view. */
export async function requireReportUser() {
  const flags = await resolvedFlags();
  if (flags.downloads?.enabled !== true) notFound();
  const session = await auth();
  const userId = session?.user?.id as string | undefined;
  if (!isValidId(userId)) redirect("/login");
  return { userId, flags };
}
