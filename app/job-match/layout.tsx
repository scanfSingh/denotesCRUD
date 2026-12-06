import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getCurrentUserId } from "@/app/actions";

export const metadata: Metadata = {
  title: "Job Match",
  description: "Paste a job description and see how your CV and topics measure up.",
  robots: { index: false, follow: false },
};

/** Route protection: signed-in users only. */
export default async function JobMatchLayout({ children }: { children: React.ReactNode }) {
  const userId = await getCurrentUserId();
  if (!userId) redirect("/login");
  return children;
}
