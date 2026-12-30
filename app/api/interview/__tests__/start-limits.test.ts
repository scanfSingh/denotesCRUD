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
const mockFeedback = jest.fn();
jest.mock("@/lib/jobReady/gates", () => ({ isInterviewFeedbackEnabled: () => mockFeedback() }));
jest.mock("@/lib/analytics/events", () => ({ trackEvent: jest.fn() }));
jest.mock("@/lib/aiLimits/guard", () => ({ ...jest.requireActual("@/lib/aiLimits/guard"), enforceAiUse: jest.fn() }));

import { NextRequest, NextResponse } from "next/server";
import { enforceAiUse } from "@/lib/aiLimits/guard";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { parseResumeFile } from "@/lib/interview/resumeParser";
import { getUserResume, saveUserResume } from "@/lib/interview/resumeStore";
import { createInterviewSession } from "@/lib/interview/store";
import { listCvTopicsForMatching } from "@/lib/jobReady/cvTopicStore";
import { buildInterviewHref, parseSetupPrefill } from "@/lib/interview/setupPrefill";
import { POST } from "../start/route";

const m = (fn: unknown) => fn as jest.Mock;
const steps = [parseResumeFile, saveUserResume, enforceAiUse, generateInterviewTurn, createInterviewSession];
const CV = { name: "cv.pdf", size: 100 };
const request = (fields: Record<string, unknown>) =>
  ({ formData: async () => ({ get: (k: string) => fields[k] ?? null }) }) as unknown as NextRequest;

beforeEach(() => {
  jest.resetAllMocks();
  mockGate.mockResolvedValue(null);
  mockFeedback.mockReturnValue(false);
  mockAuth.mockResolvedValue({ user: { id: "507f1f77bcf86cd799439011" } });
  m(parseResumeFile).mockResolvedValue({ text: "cv" });
  m(getUserResume).mockResolvedValue({ resumeText: "saved", resumeFileName: "saved.pdf" });
  m(enforceAiUse).mockResolvedValue({ exempt: true });
  m(generateInterviewTurn).mockResolvedValue({ type: "question", question: "Hi?" });
  m(createInterviewSession).mockResolvedValue({ _id: { toString: () => "sid" }, durationMinutes: 30, createdAt: new Date() });
});

const ROLE_MESSAGE = "Use 100 characters or fewer for the target role.";
const SKILLS_MESSAGE = "Use 600 characters or fewer for skills.";
const chars = (n: number) => "a".repeat(n);

it("accepts 100 and 600 characters, not counting spaces around them", async () => {
  const res = await POST(request({ role: `  ${chars(100)}  `, skills: `\n ${chars(600)} ` }));
  expect(res.status).toBe(200);
  expect(m(createInterviewSession).mock.calls[0][0].role).toBe(chars(100));
});

it.each([
  ["role", { role: chars(101) }, ROLE_MESSAGE, "ROLE_TOO_LONG"],
  ["skills", { role: "Engineer", skills: chars(601) }, SKILLS_MESSAGE, "SKILLS_TOO_LONG"],
  ["skills as a whole entry", { role: "Engineer", skills: "ab,".repeat(201) }, SKILLS_MESSAGE, "SKILLS_TOO_LONG"],
])("refuses too long a %s before anything is read, saved, counted or asked", async (_n, fields, error, code) => {
  for (const resume of [CV, undefined]) {
    const res = await POST(request({ ...fields, resume }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error, code });
  }
  [...steps, getUserResume].forEach((step) => expect(step).not.toHaveBeenCalled());
});

it("never checks CV topics used as skills", async () => {
  mockFeedback.mockReturnValue(true);
  m(listCvTopicsForMatching).mockResolvedValue(Array.from({ length: 12 }, (_, i) => ({ title: `${i}${chars(80)}` })));
  expect((await POST(request({ role: "Engineer", skills: "" }))).status).toBe(200);
});

it("accepts the longest values a job-match link can fill in", async () => {
  const href = buildInterviewHref(chars(500), Array.from({ length: 20 }, (_, i) => `${i}${chars(80)}`));
  const prefill = parseSetupPrefill(href.slice(href.indexOf("?")));
  const skills = prefill.skills.join(", ");
  expect([prefill.role.length, skills.length]).toEqual([80, 502]);
  expect((await POST(request({ role: prefill.role, skills }))).status).toBe(200);
});
