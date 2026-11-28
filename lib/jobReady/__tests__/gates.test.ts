jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    interview: { enabled: true, progressTracking: true },
    jobReady: { cvOnboarding: true, interviewFeedback: true, readinessSummary: true },
    topics: { enabled: true },
  },
}));

import { featureFlags } from "@/lib/featureFlags";
import { isInterviewFeedbackEnabled, isReadinessSummaryEnabled } from "../gates";

const flags = featureFlags as unknown as {
  interview: { enabled: boolean; progressTracking: boolean };
  jobReady: { cvOnboarding: boolean; interviewFeedback: boolean; readinessSummary: boolean };
  topics: { enabled: boolean };
};

beforeEach(() => {
  flags.interview.enabled = true;
  flags.interview.progressTracking = true;
  flags.jobReady.cvOnboarding = true;
  flags.jobReady.interviewFeedback = true;
  flags.jobReady.readinessSummary = true;
  flags.topics.enabled = true;
});

describe("gates", () => {
  it("are on when the flag and all four dependencies are on", () => {
    expect(isInterviewFeedbackEnabled()).toBe(true);
    expect(isReadinessSummaryEnabled()).toBe(true);
  });

  it.each([
    ["interview.enabled", () => (flags.interview.enabled = false)],
    ["interview.progressTracking", () => (flags.interview.progressTracking = false)],
    ["jobReady.cvOnboarding", () => (flags.jobReady.cvOnboarding = false)],
    ["topics.enabled", () => (flags.topics.enabled = false)],
  ])("are off when %s is off", (_name, turnOff) => {
    turnOff();
    expect(isInterviewFeedbackEnabled()).toBe(false);
    expect(isReadinessSummaryEnabled()).toBe(false);
  });

  it("each gate follows its own flag", () => {
    flags.jobReady.interviewFeedback = false;
    expect(isInterviewFeedbackEnabled()).toBe(false);
    expect(isReadinessSummaryEnabled()).toBe(true);
    flags.jobReady.interviewFeedback = true;
    flags.jobReady.readinessSummary = false;
    expect(isInterviewFeedbackEnabled()).toBe(true);
    expect(isReadinessSummaryEnabled()).toBe(false);
  });
});

describe("real flag defaults", () => {
  it("both flags default on", () => {
    jest.isolateModules(() => {
      jest.unmock("@/lib/featureFlags");
      const real = jest.requireActual("@/lib/featureFlags") as typeof import("@/lib/featureFlags");
      expect(real.featureFlags.jobReady.interviewFeedback).toBe(true);
      expect(real.featureFlags.jobReady.readinessSummary).toBe(true);
    });
  });
});
