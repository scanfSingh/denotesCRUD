/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn() }));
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

const req = (fields: Record<string, string>) =>
  ({ formData: async () => ({ get: (k: string) => fields[k] ?? null }) }) as unknown as NextRequest;

beforeEach(() => {
  jest.clearAllMocks();
  mockFlags.interview.roundsPractice = true;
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
    false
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
