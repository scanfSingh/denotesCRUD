import { featureFlags } from "@/lib/featureFlags";

/** /job-match page and its server actions. */
export function isJobMatchEnabled(): boolean {
  return Boolean(featureFlags.jobMatch?.enabled);
}
