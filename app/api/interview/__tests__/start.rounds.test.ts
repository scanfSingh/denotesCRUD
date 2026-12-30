/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn() }));
// The feature gate has its own tests; here the feature is on.
jest.mock("@/lib/featureGate", () => ({ featureGateResponse: async () => null }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    interview: { enabled: true, roundsPractice: true },
    jobReady: { interviewFeedback: false, cvOnboarding: false },
    topics: { enabled: true },
  },
}));
const mockGetFeatureFlags = jest.fn();
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockGetFeatureFlags() }));
jest.mock("@/lib/interview/config", () => ({
  interviewConfig: { maxResumeBytes: 5 * 1024 * 1024, gemini: { apiKey: "g" }, groq: { apiKey: "" } },
}));
jest.mock("@/lib/interview/resumeParser", () => ({ parseResumeFile: jest.fn() }));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({ createInterviewSession: jest.fn() }));
jest.mock("@/lib/interview/resumeStore", () => ({
  getUserResume: jest.fn().mockResolvedValue({ resumeText: "r", resumeFileName: "cv.pdf" }),
  saveUserResume: jest.fn(),
}));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/aiLimits/guard", () => {
  const actual = jest.requireActual("@/lib/aiLimits/guard");
  return { ...actual, enforceAiUse: jest.fn() };
});

import { NextRequest } from "next/server";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { createInterviewSession } from "@/lib/interview/store";
import { enforceAiUse } from "@/lib/aiLimits/guard";
import { featureFlags } from "@/lib/featureFlags";
import { POST } from "../start/route";

const mockFlags = featureFlags as unknown as { interview: { roundsPractice: boolean } };

const req = (fields: Record<string, string>) => {
  const sent: Record<string, string> = { role: "Dev", ...fields };
  return { formData: async () => ({ get: (k: string) => sent[k] ?? null }) } as unknown as NextRequest;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.interview.roundsPractice = true;
  // Resolved (DB) flags follow the static ones unless a test overrides them.
  mockGetFeatureFlags.mockImplementation(async () => ({
    interview: { roundsPractice: mockFlags.interview.roundsPractice },
  }));
  mockAuth.mockResolvedValue({ user: { id: "507f1f77bcf86cd799439011" } });
  (enforceAiUse as jest.Mock).mockResolvedValue({ exempt: true });
  (generateInterviewTurn as jest.Mock).mockResolvedValue({ type: "question", question: "Q1" });
  (createInterviewSession as jest.Mock).mockResolvedValue({
    _id: { toString: () => "sid" },
    durationMinutes: 30,
    createdAt: new Date(),
  });
});

it("passes valid round, mode and adaptive to the generator and store", async () => {
  const res = await POST(req({ round: "hr", mode: "practice", adaptive: "true", difficulty: "hard" }));
  const body = await res.json();
  expect(body).toMatchObject({ round: "hr", mode: "practice", adaptive: true, level: "hard" });
  expect(generateInterviewTurn).toHaveBeenCalledWith(
    expect.objectContaining({ round: "hr", mode: "practice", adaptive: true }),
    false,
    { deadlineAt: expect.any(Number) }
  );
  expect(createInterviewSession).toHaveBeenCalledWith(
    expect.objectContaining({ round: "hr", mode: "practice", adaptive: true })
  );
});

it("falls back to technical / real / non-adaptive for invalid values", async () => {
  await POST(req({ round: "<script>", mode: "cheat", adaptive: "maybe" }));
  expect(createInterviewSession).toHaveBeenCalledWith(
    expect.objectContaining({ round: "technical", mode: "real", adaptive: false })
  );
});

it("ignores the new fields when the flag is off", async () => {
  mockFlags.interview.roundsPractice = false;
  const res = await POST(req({ round: "hr", mode: "practice", adaptive: "true" }));
  const body = await res.json();
  expect(body.round).toBeUndefined();
  const arg = (createInterviewSession as jest.Mock).mock.calls[0][0];
  expect(arg.round).toBeUndefined();
  expect(arg.mode).toBeUndefined();
  expect((generateInterviewTurn as jest.Mock).mock.calls[0][0].mode).toBeUndefined();
});

describe("resolved (DB) flag", () => {
  it("DB on + static off stores the posted round/mode/adaptive", async () => {
    mockFlags.interview.roundsPractice = false;
    mockGetFeatureFlags.mockResolvedValue({ interview: { roundsPractice: true } });
    const res = await POST(req({ round: "hr", mode: "practice", adaptive: "true" }));
    expect(await res.json()).toMatchObject({ round: "hr", mode: "practice", adaptive: true });
    expect(createInterviewSession).toHaveBeenCalledWith(
      expect.objectContaining({ round: "hr", mode: "practice", adaptive: true })
    );
  });

  it("DB off + static on stores defaults and returns no round fields", async () => {
    mockFlags.interview.roundsPractice = true;
    mockGetFeatureFlags.mockResolvedValue({ interview: { roundsPractice: false } });
    const res = await POST(req({ round: "hr", mode: "practice", adaptive: "true" }));
    expect((await res.json()).round).toBeUndefined();
    const arg = (createInterviewSession as jest.Mock).mock.calls[0][0];
    expect(arg.round).toBeUndefined();
    expect(arg.mode).toBeUndefined();
  });

  it("falls back to the static flag when the DB read rejects", async () => {
    mockFlags.interview.roundsPractice = false;
    mockGetFeatureFlags.mockRejectedValue(new Error("db down"));
    const res = await POST(req({ round: "hr", mode: "practice" }));
    expect((await res.json()).round).toBeUndefined();
    mockFlags.interview.roundsPractice = true;
    const res2 = await POST(req({ round: "hr", mode: "practice" }));
    expect((await res2.json()).round).toBe("hr");
  });
});
