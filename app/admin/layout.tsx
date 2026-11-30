import Link from "next/link";
import { redirect } from "next/navigation";
import type { ReactNode } from "react";
import { getCurrentUserId, isCurrentUserAdmin } from "@/app/actions";
import Logo from "@/app/components/Logo";
import { changedCount } from "@/lib/admin/flags";
import AdminSidebar from "./components/AdminSidebar";
import StatStrip from "./components/StatStrip";
import { FOCUS } from "./components/ui";
import { getAdminStatsCached, getFlagDashboardCached } from "./data";

/**
 * Server-side gate for the whole /admin tree. This only controls what is
 * rendered: layouts don't stop sibling pages from running, so every admin
 * action and API route checks isCurrentUserAdmin() itself.
 */
export default async function AdminLayout({ children }: { children: ReactNode }) {
  const userId = await getCurrentUserId();
  if (!userId) {
    redirect("/login");
  }

  const isAdmin = await isCurrentUserAdmin();
  if (!isAdmin) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-950 p-6 text-slate-100">
        <div className="max-w-md rounded-xl border border-slate-700 bg-slate-900 p-8 text-center">
          <h1 className="text-2xl font-extrabold">Access denied</h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-300">
            You need admin access to see this page. If you think you should have it, ask an existing admin.
          </p>
          <Link
            href="/"
            className={`mt-6 inline-flex min-h-11 items-center rounded-lg bg-indigo-700 px-5 text-sm font-semibold text-white hover:bg-indigo-500 ${FOCUS}`}
          >
            Go to home
          </Link>
        </div>
      </div>
    );
  }

  const [stats, flags] = await Promise.all([getAdminStatsCached(), getFlagDashboardCached()]);
  const changed = flags.success ? changedCount(flags.flags) : 0;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <header className="flex min-h-14 flex-wrap items-center gap-3 border-b border-slate-800 px-5 py-2">
        <Logo size={30} showWordmark wordmarkClassName="text-lg font-bold" />
        <span className="rounded-md border border-amber-900 bg-amber-950 px-2 py-0.5 text-xs font-bold uppercase tracking-wider text-amber-200">
          Admin
        </span>
        <Link
          href="/"
          className={`ml-auto inline-flex min-h-11 items-center rounded-lg border border-slate-600 px-4 text-sm text-slate-200 hover:bg-slate-800 ${FOCUS}`}
        >
          Back to app
        </Link>
      </header>
      <div className="flex flex-col md:flex-row">
        <AdminSidebar userCount={stats.totalUsers} changedFlags={changed} />
        <main className="flex min-w-0 flex-1 flex-col gap-5 px-5 py-6 md:px-7">
          <StatStrip stats={stats} />
          {children}
        </main>
      </div>
    </div>
  );
}
