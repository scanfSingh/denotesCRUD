import AiSpendClient from "../components/AiSpendClient";
import { getAiSpendDashboardCached } from "../data";

export default async function AdminAiSpendPage() {
  const result = await getAiSpendDashboardCached();
  if (!result.success) {
    return (
      <div className="flex flex-col gap-3">
        <h1 tabIndex={-1} className="text-2xl font-extrabold outline-none">
          AI spend
        </h1>
        <p role="alert" className="rounded-lg border border-red-400 bg-red-950 px-3 py-2 text-sm text-red-300">
          {result.error}
        </p>
      </div>
    );
  }
  return <AiSpendClient month={result.month} providers={result.providers} />;
}
