import Link from "next/link";
import { getRagAdminStats, type RagAdminStats } from "@/app/rag-actions";
import { changedCount } from "@/lib/admin/flags";
import { formatJoined } from "@/lib/admin/users";
import FunnelSection from "./components/FunnelSection";
import { FOCUS } from "./components/ui";
import { getAdminStatsCached, getAiSpendDashboardCached, getFlagDashboardCached, getFunnelCached } from "./data";

const CARD = "rounded-xl border border-slate-800 bg-slate-900 p-4";
const LINK = `inline-flex min-h-11 items-center text-sm font-medium text-indigo-300 underline hover:text-indigo-100 ${FOCUS}`;

async function loadRag(): Promise<RagAdminStats | null> {
  try {
    return await getRagAdminStats();
  } catch {
    return null;
  }
}

export default async function AdminOverviewPage() {
  const [stats, flags, rag, aiSpend, funnel] = await Promise.all([
    getAdminStatsCached(),
    getFlagDashboardCached(),
    loadRag(),
    getAiSpendDashboardCached(),
    getFunnelCached(),
  ]);

  return (
    <div className="flex flex-col gap-4">
      <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
        Overview
      </h1>

      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-labelledby="ov-recent" className={`${CARD} lg:row-span-2`}>
          <h2 id="ov-recent" className="text-base font-bold">
            Recent signups
          </h2>
          {stats.recentUsers.length === 0 ? (
            <p className="mt-2 text-sm text-slate-300">No users yet.</p>
          ) : (
            <ul className="mt-2 divide-y divide-slate-800">
              {stats.recentUsers.slice(0, 5).map((u) => (
                <li key={u._id}>
                  <Link
                    href="/admin/users"
                    className={`flex min-h-11 flex-wrap items-center justify-between gap-x-3 rounded-lg py-2 hover:bg-slate-800 ${FOCUS}`}
                  >
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-semibold">{u.name}</span>
                      <span className="truncate text-xs text-slate-300">{u.email}</span>
                    </span>
                    <span className="text-xs text-slate-300">{formatJoined(u.createdAt)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <Link href="/admin/users" className={LINK}>
            See all users
          </Link>
        </section>

        <section aria-labelledby="ov-kb" className={CARD}>
          <h2 id="ov-kb" className="text-base font-bold">
            Knowledge base
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            {rag === null
              ? "Status unavailable"
              : rag.configured
                ? `Connected · ${rag.vectorCount ?? 0} chunks indexed`
                : "Not configured"}
          </p>
          <Link href="/admin/knowledge" className={LINK}>
            Manage knowledge base
          </Link>
        </section>

        <section aria-labelledby="ov-ai-spend" className={CARD}>
          <h2 id="ov-ai-spend" className="text-base font-bold">
            AI spend
          </h2>
          {aiSpend.success ? (
            <ul className="mt-2 text-sm text-slate-300">
              {aiSpend.providers.map((p) => (
                <li key={p.provider}>{`${p.label}: $${p.monthSpendUsd.toFixed(2)} of $${p.cap.toFixed(2)}`}</li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-slate-300">Status unavailable</p>
          )}
          <Link href="/admin/ai-spend" className={LINK}>
            Manage AI spend
          </Link>
        </section>

        <section aria-labelledby="ov-flags" className={CARD}>
          <h2 id="ov-flags" className="text-base font-bold">
            Feature flags
          </h2>
          <p className="mt-2 text-sm text-slate-300">
            {flags.success
              ? `${changedCount(flags.flags)} changed of ${flags.flags.length} flags`
              : "Flags unavailable"}
          </p>
          <Link href="/admin/flags" className={LINK}>
            Manage feature flags
          </Link>
        </section>

        <FunnelSection funnel={funnel} />
      </div>
    </div>
  );
}
