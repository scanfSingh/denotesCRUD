import type { Metadata } from "next";
import { requireReportUser } from "./gate";

export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

export default async function ReportsLayout({ children }: { children: React.ReactNode }) {
  await requireReportUser();
  return (
    <main className="min-h-screen bg-white text-gray-900" style={{ colorScheme: "light" }}>
      {children}
    </main>
  );
}
