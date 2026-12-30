/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
const mockGetFlags = jest.fn();
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockGetFlags() }));
jest.mock("@/lib/interview/config", () => ({
  interviewConfig: { maxResumeBytes: 1024, gemini: { apiKey: "g" }, groq: { apiKey: "" } },
}));
jest.mock("@/lib/interview/resumeParser", () => ({ parseResumeFile: jest.fn() }));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({ createInterviewSession: jest.fn() }));
jest.mock("@/lib/interview/resumeStore", () => ({ getUserResume: jest.fn(), saveUserResume: jest.fn() }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/analytics/events", () => ({ trackEvent: jest.fn() }));
jest.mock("@/lib/aiLimits/guard", () => ({
  ...jest.requireActual("@/lib/aiLimits/guard"),
  enforceAiUse: jest.fn(),
}));

import { NextRequest } from "next/server";
import { FEATURE_CHECK_FAILED, FEATURE_OFF } from "@/lib/ai/messages";
import { enforceAiUse } from "@/lib/aiLimits/guard";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { saveUserResume } from "@/lib/interview/resumeStore";
import { createInterviewSession } from "@/lib/interview/store";
import { POST } from "../start/route";

const formData = jest.fn();
const request = { formData } as unknown as NextRequest;

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "507f1f77bcf86cd799439011" } });
});

it.each([
  ["404 when mock interviews are off", 404, FEATURE_OFF["interview.enabled"], async () => ({ interview: { enabled: false } })],
  ["503 when the setting cannot be read", 503, FEATURE_CHECK_FAILED, async () => { throw new Error("down"); }],
])("answers %s, before the form, a save, usage or the AI", async (_name, status, error, flags) => {
  mockGetFlags.mockImplementation(flags);
  const res = await POST(request);
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual({ error });
  [formData, saveUserResume, createInterviewSession, enforceAiUse, generateInterviewTurn].forEach((m) =>
    expect(m).not.toHaveBeenCalled()
  );
});

it("asks for a sign-in before it reads the setting", async () => {
  mockAuth.mockResolvedValue(null);
  expect((await POST(request)).status).toBe(401);
  expect(mockGetFlags).not.toHaveBeenCalled();
});
