import { featureFlags, type FeatureFlags } from "@/lib/featureFlags";
import { canRemoveCvInProfile, cvRemovalWay } from "../cvRemoval";

const flags = (cv: boolean, deletion: boolean): FeatureFlags => ({
  ...featureFlags,
  jobReady: { ...featureFlags.jobReady, cvOnboarding: cv },
  topics: { ...featureFlags.topics, enabled: true },
  account: { selfDeletion: deletion },
});

it("needs the stored CV and topics flags", () => {
  expect(canRemoveCvInProfile(flags(true, false))).toBe(true);
  expect(canRemoveCvInProfile(flags(false, false))).toBe(false);
  expect(canRemoveCvInProfile({ ...flags(true, false), topics: { ...featureFlags.topics, enabled: false } })).toBe(false);
});

it("names the first way that is available", () => {
  expect(cvRemovalWay(flags(true, true), true)).toBe("profile");
  expect(cvRemovalWay(flags(false, true), true)).toBe("account");
  expect(cvRemovalWay(flags(false, false), true)).toBe("privacy-page");
  expect(cvRemovalWay(flags(false, false), false)).toBeNull();
});
