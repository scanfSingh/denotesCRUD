import { featureFlags } from "@/lib/featureFlags";

/** Report card flag plus the interview/progress/verdict flags it depends on. */
export function isReportCardEnabled(): boolean {
  return (
    Boolean(featureFlags.jobReady?.reportCard) &&
    Boolean(featureFlags.interview?.enabled) &&
    Boolean(featureFlags.interview?.progressTracking) &&
    Boolean(featureFlags.interview?.jobReadyVerdict)
  );
}
