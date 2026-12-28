import { featureFlags, type FeatureFlags } from "@/lib/featureFlags";
import { getFeatureFlags } from "@/lib/featureFlagOverrides";

/** Resolved (DB-backed, admin-toggled) flags, falling back to the env defaults if the DB read fails. */
export async function resolvedFlags(): Promise<FeatureFlags> {
  try {
    return await getFeatureFlags();
  } catch {
    return featureFlags;
  }
}

/** downloads.enabled, default OFF, so a DB hiccup can't enable the feature. */
export async function isDownloadsEnabled(): Promise<boolean> {
  return (await resolvedFlags()).downloads?.enabled === true;
}
