/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock("@/lib/featureGate", () => ({ featureGateResponse: async () => null }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: async () => ({ interview: { roundsPractice: false } }) }));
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
import { AiBudgetError } from "@/lib/ai/budget";
import { INTERVIEW_START_FAILED, INTERVIEW_START_FAILED_CV_SAVED } from "@/lib/ai/messages";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { parseResumeFile } from "@/lib/interview/resumeParser";
import { getUserResume, saveUserResume } from "@/lib/interview/resumeStore";
import { createInterviewSession } from "@/lib/interview/store";
import { POST } from "../start/route";

const m = (fn: unknown) => fn as jest.Mock;
const CV = { name: "cv.pdf", size: 100 };
const request = (file?: object) =>
  ({ formData: async () => ({ get: (k: string) => (k === "resume" && file) || (k === "role" && "Dev") || null }) }) as unknown as NextRequest;
const technical = new Error("Set GEMINI_API_KEY and/or GROQ_API_KEY for Gemini or Groq.");

beforeEach(() => {
  jest.resetAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "507f1f77bcf86cd799439011" } });
  m(parseResumeFile).mockResolvedValue({ text: "cv" });
  m(getUserResume).mockResolvedValue({ resumeText: "saved", resumeFileName: "saved.pdf" });
  m(enforceAiUse).mockResolvedValue({ exempt: true });
  m(generateInterviewTurn).mockResolvedValue({ type: "question", question: "Hi?" });
});

async function expectReply(res: Response, status: number, error: string) {
  expect(res.status).toBe(status);
  expect(await res.json()).toEqual({ error });
}

it.each([
  ["a CV that was just saved", CV],
  ["a CV already on file", undefined],
])("says that the CV is saved when the first question fails, for %s", async (_name, file) => {
  m(generateInterviewTurn).mockRejectedValue(technical);
  await expectReply(await POST(request(file)), 503, INTERVIEW_START_FAILED_CV_SAVED);
  expect(createInterviewSession).not.toHaveBeenCalled();
  expect(mockLogError).toHaveBeenCalledTimes(1);
});

it.each([
  ["the CV cannot be saved", saveUserResume, CV],
  ["the saved CV cannot be read", getUserResume, undefined],
  ["the interview cannot be stored", createInterviewSession, undefined],
])("does not mention the CV when %s", async (_name, step, file) => {
  m(step).mockRejectedValue(technical);
  await expectReply(await POST(request(file)), 503, INTERVIEW_START_FAILED);
});

it("does not mention the CV when the sign-in check fails", async () => {
  mockAuth.mockRejectedValue(technical);
  await expectReply(await POST(request()), 503, INTERVIEW_START_FAILED);
});

it("keeps the text and status of a file problem", async () => {
  m(parseResumeFile).mockRejectedValue(new Error("Unsupported resume format - upload a PDF or Word (.docx) file."));
  await expectReply(await POST(request(CV)), 400, "Unsupported resume format - upload a PDF or Word (.docx) file.");
  expect(generateInterviewTurn).not.toHaveBeenCalled();
});

it.each([
  ["limit", new AiLimitError("interview", 60, new Date(Date.now() + 1000)), 429, "AI_LIMIT_REACHED"],
  ["budget", new AiBudgetError(), 503, "AI_BUDGET_REACHED"],
])("keeps the %s reply when it is reached during the first question", async (_name, error, status, code) => {
  m(generateInterviewTurn).mockRejectedValue(error);
  const res = await POST(request());
  expect(res.status).toBe(status);
  expect((await res.json()).code).toBe(code);
});
