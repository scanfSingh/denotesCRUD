import Navigation from "@/app/components/Navigation";
import { getLatestJobMatch } from "@/app/job-match-actions";
import JobMatchClient from "./JobMatchClient";

export default async function JobMatchPage() {
  const initial = await getLatestJobMatch();
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <Navigation />
      <JobMatchClient initial={initial} />
    </div>
  );
}
