import { verifiedPercent } from "@/lib/admin/users";

export interface StatStripStats {
  totalUsers: number;
  verifiedUsers: number;
  totalTopics: number;
  totalNotes: number;
  totalTasks: number;
}

const fmt = (n: number) => n.toLocaleString("en-US");

/** Compact stats at the top of every admin section (server component). */
export default function StatStrip({ stats }: { stats: StatStripStats }) {
  const pct = verifiedPercent(stats.verifiedUsers, stats.totalUsers);
  const cells: { label: string; value: string; extra?: string }[] = [
    { label: "Total users", value: fmt(stats.totalUsers) },
    { label: "Verified", value: fmt(stats.verifiedUsers), extra: `${pct}%` },
    { label: "Topics", value: fmt(stats.totalTopics) },
    { label: "Notes", value: fmt(stats.totalNotes) },
    { label: "Tasks", value: fmt(stats.totalTasks) },
  ];
  return (
    <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {cells.map((c) => (
        <div key={c.label} className="rounded-xl border border-slate-800 bg-slate-900 px-4 py-3.5">
          <dt className="text-xs text-slate-300">{c.label}</dt>
          <dd className="mt-1 text-2xl font-bold tabular-nums">
            {c.value}{" "}
            {c.extra ? <span className="ml-1 text-sm font-medium text-slate-300">{c.extra}</span> : null}
          </dd>
        </div>
      ))}
    </dl>
  );
}
