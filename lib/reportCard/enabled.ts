import { resolvedFlags } from "@/lib/export/enabled";

/** Report card flag plus the interview/progress/verdict flags it depends on. Admin (DB) flags decide. */
export async function isReportCardEnabled(): Promise<boolean> {
  const flags = await resolvedFlags();
  return (
    Boolean(flags.jobReady?.reportCard) &&
    Boolean(flags.interview?.enabled) &&
    Boolean(flags.interview?.progressTracking) &&
    Boolean(flags.interview?.jobReadyVerdict)
  );
}

/** The public /u/<slug> page and image depend on the report card flag alone. */
export async function isPublicReportCardEnabled(): Promise<boolean> {
  const flags = await resolvedFlags();
  return Boolean(flags.jobReady?.reportCard);
}
