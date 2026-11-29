import { featureFlags } from "@/lib/featureFlags";

/** Shared dependencies of both Phase 2 flags. */
function dependenciesOn(): boolean {
  return (
    Boolean(featureFlags.interview?.enabled) &&
    Boolean(featureFlags.interview?.progressTracking) &&
    Boolean(featureFlags.jobReady?.cvOnboarding) &&
    Boolean(featureFlags.topics?.enabled)
  );
}

/** CV-seeded interviews, per-CV scores and feedback append. */
export function isInterviewFeedbackEnabled(): boolean {
  return Boolean(featureFlags.jobReady?.interviewFeedback) && dependenciesOn();
}

/** "How job-ready am I?" summary on home. */
export function isReadinessSummaryEnabled(): boolean {
  return Boolean(featureFlags.jobReady?.readinessSummary) && dependenciesOn();
}

/** "Job ready" verdict and graph (Progress tab and home). */
export function isJobReadyVerdictEnabled(): boolean {
  return (
    Boolean(featureFlags.interview?.jobReadyVerdict) &&
    Boolean(featureFlags.interview?.enabled) &&
    Boolean(featureFlags.interview?.progressTracking)
  );
}
