/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
// The feature gate has its own tests; here the feature is on.
jest.mock("@/lib/featureGate", () => ({ featureGateResponse: async () => null }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    interview: { enabled: true, progressTracking: true },
    jobReady: { cvOnboarding: true, interviewFeedback: true },
    topics: { enabled: true },
  },
}));
jest.mock("@/lib/interview/config", () => ({
  interviewConfig: { maxResumeBytes: 5 * 1024 * 1024, gemini: { apiKey: "g" }, groq: { apiKey: "" } },
}));
jest.mock("@/lib/interview/resumeParser", () => ({ parseResumeFile: jest.fn() }));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({ createInterviewSession: jest.fn() }));
jest.mock("@/lib/interview/resumeStore", () => ({ getUserResume: jest.fn(), saveUserResume: jest.fn() }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));

import { NextRequest } from "next/server";
import * as parserMod from "@/lib/interview/resumeParser";
import * as genMod from "@/lib/interview/generator";
import * as storeMod from "@/lib/interview/store";
import * as resumeMod from "@/lib/interview/resumeStore";
import * as cvMod from "@/lib/jobReady/cvTopicStore";
import { featureFlags } from "@/lib/featureFlags";
import { POST } from "../start/route";

// The daily AI limit is covered in lib/aiLimits and the *-limit tests; here it never blocks.
jest.mock("@/lib/aiLimits/guard", () => ({
  enforceAiUse: jest.fn().mockResolvedValue({ exempt: true }),
  AiLimitError: class AiLimitError extends Error {},
  aiLimitResponse: jest.fn(),
  aiLimitActionResult: jest.fn(),
}));


const parser = parserMod as unknown as Record<string, jest.Mock>;
const gen = genMod as unknown as Record<string, jest.Mock>;
const store = storeMod as unknown as Record<string, jest.Mock>;
const resume = resumeMod as unknown as Record<string, jest.Mock>;
const cv = cvMod as unknown as Record<string, jest.Mock>;
const flags = featureFlags as unknown as { jobReady: { interviewFeedback: boolean } };

const UID = "507f1f77bcf86cd799439011";
const SESSION = "507f1f77bcf86cd799439099";

function request(fields: Record<string, string>, file?: { name: string; size: number }) {
  const form = new Map<string, unknown>(Object.entries({ role: "Backend Engineer", ...fields }));
  if (file) form.set("resume", file);
  return { formData: async () => ({ get: (k: string) => form.get(k) ?? null }) } as unknown as NextRequest;
}

const topicList = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ id: `t${i}`, title: `Topic ${i}`, cvKey: `topic ${i}` }));

beforeEach(() => {
  jest.resetAllMocks();
  flags.jobReady.interviewFeedback = true;
  mockAuth.mockResolvedValue({ user: { id: UID } });
  resume.getUserResume.mockResolvedValue({ resumeText: "SAVED-CV-TEXT", resumeFileName: "saved.pdf" });
  cv.listCvTopicsForMatching.mockResolvedValue(topicList(3));
  gen.generateInterviewTurn.mockResolvedValue({ type: "question", question: "First?" });
  store.createInterviewSession.mockImplementation(async (input: { durationMinutes: number }) => ({
    _id: { toString: () => SESSION },
    durationMinutes: input.durationMinutes,
    createdAt: new Date("2026-11-28T10:00:00Z"),
  }));
});

describe("POST /api/interview/start with CV topics", () => {
  it("seeds skills from CV topic titles (CV order, max 12) with no file and no typed skills", async () => {
    cv.listCvTopicsForMatching.mockResolvedValue(topicList(15));
    const res = await POST(request({ skills: "  " }));
    const body = await res.json();
    expect(res.status).toBe(200);
    const titles = topicList(12).map((t) => t.title);
    expect(gen.generateInterviewTurn.mock.calls[0][0]).toMatchObject({ skills: titles, cvTopics: titles });
    expect(store.createInterviewSession.mock.calls[0][0]).toMatchObject({ skills: titles, cvTopicTitles: titles });
    expect(body).toMatchObject({ sessionId: SESSION, resumeSource: "saved", cvTopicCount: 12, resumeFileName: "saved.pdf" });
    expect(cv.listCvTopicsForMatching).toHaveBeenCalledWith(UID);
  });

  it("uses typed skills as typed while CV topics remain the preferred labels", async () => {
    await POST(request({ skills: "Go, Rust" }));
    expect(gen.generateInterviewTurn.mock.calls[0][0]).toMatchObject({
      skills: ["Go", "Rust"],
      cvTopics: ["Topic 0", "Topic 1", "Topic 2"],
    });
    expect(store.createInterviewSession.mock.calls[0][0].skills).toEqual(["Go", "Rust"]);
  });

  it("uses the chosen file for the session, saves it as before, and does not seed skills from titles", async () => {
    parser.parseResumeFile.mockResolvedValue({ text: "UPLOADED-CV-TEXT" });
    const res = await POST(request({ skills: "" }, { name: "new.pdf", size: 100 }));
    const body = await res.json();
    expect(gen.generateInterviewTurn.mock.calls[0][0]).toMatchObject({ resumeText: "UPLOADED-CV-TEXT", skills: [] });
    expect(resume.saveUserResume).toHaveBeenCalledWith(UID, {
      resumeText: "UPLOADED-CV-TEXT",
      resumeFileName: "new.pdf",
      source: "interview",
    });
    expect(resume.getUserResume).not.toHaveBeenCalled();
    expect(body).toMatchObject({ resumeSource: "upload", cvTopicCount: 3, resumeFileName: "new.pdf" });
    expect(store.createInterviewSession.mock.calls[0][0].cvTopicTitles).toHaveLength(3);
  });

  it("returns the existing 400 with no saved CV and no file", async () => {
    resume.getUserResume.mockResolvedValue(null);
    const res = await POST(request({}));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toBe("Upload a resume file (PDF or DOCX)");
    expect(store.createInterviewSession).not.toHaveBeenCalled();
  });

  it("omits cvTopics and titles when the user has no CV topics", async () => {
    cv.listCvTopicsForMatching.mockResolvedValue([]);
    const res = await POST(request({ skills: "" }));
    const body = await res.json();
    expect(gen.generateInterviewTurn.mock.calls[0][0]).not.toHaveProperty("cvTopics");
    expect(store.createInterviewSession.mock.calls[0][0]).not.toHaveProperty("cvTopicTitles");
    expect(body).toMatchObject({ resumeSource: "saved", cvTopicCount: 0 });
  });

  it("requires a session", async () => {
    mockAuth.mockResolvedValue(null);
    expect((await POST(request({}))).status).toBe(401);
    expect(cv.listCvTopicsForMatching).not.toHaveBeenCalled();
  });
});

describe("POST /api/interview/start with the flag off", () => {
  it("behaves like before: no CV lookup, typed skills only, no new response fields", async () => {
    flags.jobReady.interviewFeedback = false;
    const res = await POST(request({ skills: "" }));
    const body = await res.json();
    expect(cv.listCvTopicsForMatching).not.toHaveBeenCalled();
    expect(gen.generateInterviewTurn.mock.calls[0][0]).toEqual({
      resumeText: "SAVED-CV-TEXT",
      skills: [],
      role: "Backend Engineer",
      difficulty: "medium",
      turns: [],
    });
    expect(store.createInterviewSession.mock.calls[0][0]).not.toHaveProperty("cvTopicTitles");
    expect(body).not.toHaveProperty("resumeSource");
    expect(body).not.toHaveProperty("cvTopicCount");
    expect(body.resumeFileName).toBe("saved.pdf");
  });
});
