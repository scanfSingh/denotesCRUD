import FlagsClient from "../components/FlagsClient";
import { getFlagDashboardCached } from "../data";

export default async function AdminFlagsPage() {
  const result = await getFlagDashboardCached();
  if (!result.success) {
    return (
      <div className="flex flex-col gap-3">
        <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
          Feature flags
        </h1>
        <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
          {result.error}
        </p>
      </div>
    );
  }
  return <FlagsClient flags={result.flags} />;
}
