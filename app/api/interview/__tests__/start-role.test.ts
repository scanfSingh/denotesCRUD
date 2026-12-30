/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const mockGate = jest.fn();
jest.mock("@/lib/featureGate", () => ({ featureGateResponse: () => mockGate() }));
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
jest.mock("@/lib/interview/resumeStore", () => ({ getUserResume: jest.fn(), saveUserResume: jest.fn() }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/analytics/events", () => ({ trackEvent: jest.fn() }));
jest.mock("@/lib/aiLimits/guard", () => ({ ...jest.requireActual("@/lib/aiLimits/guard"), enforceAiUse: jest.fn() }));

import { NextRequest, NextResponse } from "next/server";
import { enforceAiUse } from "@/lib/aiLimits/guard";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { parseResumeFile } from "@/lib/interview/resumeParser";
import { getUserResume, saveUserResume } from "@/lib/interview/resumeStore";
import { createInterviewSession } from "@/lib/interview/store";
import { POST } from "../start/route";

const m = (fn: unknown) => fn as jest.Mock;
const steps = [parseResumeFile, saveUserResume, enforceAiUse, generateInterviewTurn, createInterviewSession];
const CV = { name: "cv.pdf", size: 100 };
const request = (fields: Record<string, unknown>) =>
  ({ formData: async () => ({ get: (k: string) => fields[k] ?? null }) }) as unknown as NextRequest;

beforeEach(() => {
  jest.resetAllMocks();
  mockGate.mockResolvedValue(null);
  mockAuth.mockResolvedValue({ user: { id: "507f1f77bcf86cd799439011" } });
  m(parseResumeFile).mockResolvedValue({ text: "cv" });
  m(getUserResume).mockResolvedValue({ resumeText: "saved", resumeFileName: "saved.pdf" });
  m(enforceAiUse).mockResolvedValue({ exempt: true });
  m(generateInterviewTurn).mockResolvedValue({ type: "question", question: "Hi?" });
  m(createInterviewSession).mockResolvedValue({ _id: { toString: () => "sid" }, durationMinutes: 30, createdAt: new Date() });
});

const ROLES: [string, unknown][] = [
  ["a missing", undefined],
  ["an empty", ""],
  ["a whitespace-only", " \n\t "],
  ["a non-text", { name: "role.txt", size: 3 }],
];

it.each(ROLES.flatMap(([name, role]) => [[name, "a new CV", role, CV], [name, "the saved CV", role, undefined]] as const))(
  "refuses %s role with %s before anything is saved, counted or asked",
  async (_name, _cv, role, resume) => {
    const res = await POST(request({ role, resume }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "Enter a target role to start your interview.", code: "ROLE_REQUIRED" });
    steps.forEach((step) => expect(step).not.toHaveBeenCalled());
  }
);

it("uses and stores the role without spaces around it", async () => {
  expect((await POST(request({ role: "  Backend  " }))).status).toBe(200);
  expect(m(generateInterviewTurn).mock.calls[0][0].role).toBe("Backend");
  expect(m(createInterviewSession).mock.calls[0][0].role).toBe("Backend");
});

it("still answers signed out and switched off first", async () => {
  mockGate.mockResolvedValue(NextResponse.json({ error: "off" }, { status: 404 }));
  expect((await POST(request({}))).status).toBe(404);
  mockAuth.mockResolvedValue(null);
  expect((await POST(request({}))).status).toBe(401);
});
