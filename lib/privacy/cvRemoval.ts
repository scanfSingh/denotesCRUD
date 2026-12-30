/** Client-safe: which ways of removing a CV can be named. */
import { featureFlags, type FeatureFlags } from "@/lib/featureFlags";

/** Delete CV in Profile needs the stored flags and the built-in ones. */
export function canRemoveCvInProfile(flags: FeatureFlags): boolean {
  return Boolean(
    flags.jobReady?.cvOnboarding &&
      flags.topics?.enabled &&
      featureFlags.jobReady.cvOnboarding &&
      featureFlags.topics.enabled
  );
}

export type CvRemovalWay = "profile" | "account" | "privacy-page" | null;

export function cvRemovalWay(flags: FeatureFlags, privacyPublished: boolean): CvRemovalWay {
  if (canRemoveCvInProfile(flags)) return "profile";
  if (flags.account?.selfDeletion) return "account";
  return privacyPublished ? "privacy-page" : null;
}
