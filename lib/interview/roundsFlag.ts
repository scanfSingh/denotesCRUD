import { featureFlags } from "@/lib/featureFlags";
import { getFeatureFlags } from "@/lib/featureFlagOverrides";

/**
 * Resolved (DB-backed, admin-toggled) value of interview.roundsPractice, so
 * the server agrees with the page. If the DB read fails, falls back to the
 * static env flag (default OFF) so a DB hiccup can't enable the feature.
 */
export async function isRoundsPracticeEnabled(): Promise<boolean> {
  try {
    const flags = await getFeatureFlags();
    return flags.interview.roundsPractice === true;
  } catch {
    return featureFlags.interview.roundsPractice;
  }
}
