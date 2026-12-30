/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
// The feature gate has its own tests; here the feature is on.
jest.mock("@/lib/featureGate", () => ({ featureGateResponse: async () => null }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: { interview: { enabled: true }, jobReady: { interviewFeedback: false, cvOnboarding: false }, topics: { enabled: true } },
}));
jest.mock("@/lib/interview/config", () => ({
  interviewConfig: { maxResumeBytes: 1024 * 1024, gemini: { apiKey: "g" }, groq: { apiKey: "" } },
}));
jest.mock("@/lib/interview/resumeParser", () => ({ parseResumeFile: jest.fn() }));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({ createInterviewSession: jest.fn() }));
jest.mock("@/lib/interview/resumeStore", () => ({ getUserResume: jest.fn(), saveUserResume: jest.fn() }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/analytics/events", () => ({ trackEvent: jest.fn() }));
jest.mock("@/lib/aiLimits/guard", () => {
  const actual = jest.requireActual("@/lib/aiLimits/guard");
  return { ...actual, enforceAiUse: jest.fn() };
});

import { NextRequest } from "next/server";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { createInterviewSession } from "@/lib/interview/store";
import { parseResumeFile } from "@/lib/interview/resumeParser";
import { getUserResume, saveUserResume } from "@/lib/interview/resumeStore";
import { trackEvent } from "@/lib/analytics/events";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { POST } from "../start/route";

const UID = "507f1f77bcf86cd799439011";
const track = trackEvent as jest.Mock;
const save = saveUserResume as jest.Mock;

const request = (file?: { name: string; size: number }) =>
  ({ formData: async () => ({ get: (k: string) => (k === "resume" && file) || (k === "role" && "Dev") || null }) }) as unknown as NextRequest;
const CV = { name: "cv.pdf", size: 100 };

beforeEach(() => {
  jest.resetAllMocks();
  mockAuth.mockResolvedValue({ user: { id: UID } });
  (parseResumeFile as jest.Mock).mockResolvedValue({ text: "cv text" });
  (getUserResume as jest.Mock).mockResolvedValue({ resumeText: "saved", resumeFileName: "saved.pdf" });
  save.mockResolvedValue(undefined);
  track.mockResolvedValue(undefined);
  (enforceAiUse as jest.Mock).mockResolvedValue({ limit: 60, used: 1, remaining: 59 });
  (generateInterviewTurn as jest.Mock).mockResolvedValue({ type: "question", question: "Hi?" });
  (createInterviewSession as jest.Mock).mockResolvedValue({
    _id: { toString: () => "sid" },
    durationMinutes: 30,
    createdAt: new Date(),
  });
});

it("AC-4.1 AC-4.2 records the upload once for the user, after the CV is saved", async () => {
  expect((await POST(request(CV))).status).toBe(200);
  expect(track.mock.calls).toEqual([[UID, "cv_uploaded"]]);
  expect(save.mock.invocationCallOrder[0]).toBeLessThan(track.mock.invocationCallOrder[0]);
});

it.each([
  ["the daily limit is reached", 429, () => (enforceAiUse as jest.Mock).mockRejectedValue(new AiLimitError("interview", 60, new Date()))],
  ["the AI fails", 503, () => (generateInterviewTurn as jest.Mock).mockRejectedValue(new Error("x"))],
])("AC-4.1 still records the upload when %s", async (_n, status, breakIt) => {
  breakIt();
  expect((await POST(request(CV))).status).toBe(status);
  expect(track.mock.calls).toEqual([[UID, "cv_uploaded"]]);
});

it("AC-4.1 records nothing for the saved CV", async () => {
  expect((await POST(request())).status).toBe(200);
  expect(track).not.toHaveBeenCalled();
});

it.each([
  ["a file that is too large", 400, { name: "cv.pdf", size: 2 * 1024 * 1024 }, () => {}],
  ["an unreadable file", 400, CV, () => (parseResumeFile as jest.Mock).mockRejectedValue(new Error("x"))],
  ["a failed save", 503, CV, () => save.mockRejectedValue(new Error("x"))],
])("AC-4.1 records nothing for %s", async (_n, status, file, breakIt) => {
  breakIt();
  expect((await POST(request(file))).status).toBe(status);
  expect(track).not.toHaveBeenCalled();
});

it("AC-4.2 starts the interview while the recording has not settled", async () => {
  track.mockReturnValue(new Promise(() => {}));
  expect((await POST(request(CV))).status).toBe(200);
  expect(track).toHaveBeenCalledTimes(1);
});
