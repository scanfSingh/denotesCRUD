/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: { interview: { enabled: true }, jobReady: { interviewFeedback: false, cvOnboarding: false }, topics: { enabled: true } },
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
  return { ...actual, enforceAiLimit: jest.fn() };
});

import { NextRequest } from "next/server";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { createInterviewSession } from "@/lib/interview/store";
import { AiLimitError, aiLimitMessage, enforceAiLimit } from "@/lib/aiLimits/guard";
import { POST } from "../start/route";

const req = () => ({ formData: async () => ({ get: () => null }) }) as unknown as NextRequest;

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "507f1f77bcf86cd799439011" } });
});

it("returns 429 with the limit body and does not call the LLM", async () => {
  (enforceAiLimit as jest.Mock).mockRejectedValue(new AiLimitError("interview", 60, new Date(Date.now() + 3600_000)));
  const res = await POST(req());
  expect(res.status).toBe(429);
  expect(res.headers.get("Retry-After")).toBeTruthy();
  const body = await res.json();
  expect(body).toMatchObject({ error: aiLimitMessage("interview"), code: "AI_LIMIT_REACHED", feature: "interview" });
  expect(generateInterviewTurn).not.toHaveBeenCalled();
  expect(createInterviewSession).not.toHaveBeenCalled();
});

it("proceeds when allowed", async () => {
  (enforceAiLimit as jest.Mock).mockResolvedValue({ limit: 60, used: 1, remaining: 59 });
  (generateInterviewTurn as jest.Mock).mockResolvedValue({ type: "question", question: "Hi?" });
  (createInterviewSession as jest.Mock).mockResolvedValue({
    _id: { toString: () => "sid" },
    durationMinutes: 30,
    createdAt: new Date(),
  });
  const res = await POST(req());
  expect(res.status).toBe(200);
  expect(generateInterviewTurn).toHaveBeenCalledTimes(1);
});
