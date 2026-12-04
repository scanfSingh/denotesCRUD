/** @jest-environment node */
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: { jobReady: { cvOnboarding: true }, topics: { enabled: true } },
}));
jest.mock("@/lib/interview/config", () => ({
  interviewConfig: {
    maxResumeBytes: 5 * 1024 * 1024,
    gemini: { apiKey: "g" },
    groq: { apiKey: "" },
  },
}));
jest.mock("@/lib/interview/resumeParser", () => ({ parseResumeFile: jest.fn() }));
jest.mock("@/lib/interview/resumeStore", () => ({
  saveUserResume: jest.fn(),
  getUserResume: jest.fn(),
}));
jest.mock("@/lib/jobReady/llm", () => ({ generateJsonText: jest.fn() }));
jest.mock("@/lib/jobReady/stateStore", () => ({
  startUpload: jest.fn(),
  savePlan: jest.fn(),
  getState: jest.fn(),
  getDismissedCvKeys: jest.fn(),
}));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ ensureCvSubject: jest.fn() }));

import { NextRequest } from "next/server";
import * as parserMod from "@/lib/interview/resumeParser";
import * as resumeMod from "@/lib/interview/resumeStore";
import * as llmMod from "@/lib/jobReady/llm";
import * as stateMod from "@/lib/jobReady/stateStore";
import * as topicMod from "@/lib/jobReady/cvTopicStore";
import { featureFlags } from "@/lib/featureFlags";
import { interviewConfig } from "@/lib/interview/config";
import { POST } from "../cv/route";

// The daily AI limit is covered in lib/aiLimits and the *-limit tests; here it never blocks.
jest.mock("@/lib/aiLimits/guard", () => ({
  enforceAiUse: jest.fn().mockResolvedValue({ exempt: true }),
  AiLimitError: class AiLimitError extends Error {},
  aiLimitResponse: jest.fn(),
  aiLimitActionResult: jest.fn(),
}));


const parser = parserMod as unknown as Record<string, jest.Mock>;
const resume = resumeMod as unknown as Record<string, jest.Mock>;
const llm = llmMod as unknown as Record<string, jest.Mock>;
const state = stateMod as unknown as Record<string, jest.Mock>;
const topics = topicMod as unknown as Record<string, jest.Mock>;
const flags = featureFlags as unknown as { jobReady: { cvOnboarding: boolean }; topics: { enabled: boolean } };
const cfg = interviewConfig as unknown as { gemini: { apiKey: string }; groq: { apiKey: string } };

const UID = "507f1f77bcf86cd799439011";
const SECRET = "SECRET-CV-BODY-jane@example.com";

function file(name: string, type: string, bytes: number[], size = bytes.length) {
  return { name, type, size, arrayBuffer: async () => new Uint8Array(bytes).buffer };
}
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31];
const ZIP = [0x50, 0x4b, 0x03, 0x04];

function req(f: unknown) {
  return { formData: async () => ({ get: () => f }) } as unknown as NextRequest;
}

beforeEach(() => {
  jest.resetAllMocks();
  flags.jobReady.cvOnboarding = true;
  flags.topics.enabled = true;
  cfg.gemini.apiKey = "g";
  mockAuth.mockResolvedValue({ user: { id: UID } });
  state.startUpload.mockResolvedValue({ ok: true });
  state.getState.mockResolvedValue(null);
  state.getDismissedCvKeys.mockResolvedValue([]);
  state.savePlan.mockResolvedValue(undefined);
  resume.getUserResume.mockResolvedValue({ resumeFileName: "cv.pdf", resumeText: SECRET, updatedAt: new Date("2026-01-01") });
  resume.saveUserResume.mockResolvedValue(undefined);
  topics.ensureCvSubject.mockResolvedValue("subj1");
  parser.parseResumeFile.mockResolvedValue({ text: SECRET, truncated: false });
  llm.generateJsonText.mockResolvedValue(JSON.stringify({ items: [{ title: "React", kind: "skill" }, { title: "AWS", kind: "technology" }] }));
});

describe("auth and flags", () => {
  it("returns 401 without a session and touches nothing", async () => {
    mockAuth.mockResolvedValue(null);
    const res = await POST(req(file("cv.pdf", "application/pdf", PDF)));
    expect(res.status).toBe(401);
    expect(state.startUpload).not.toHaveBeenCalled();
    expect(resume.saveUserResume).not.toHaveBeenCalled();
  });

  it("returns 404 when the flag or topics is off", async () => {
    flags.jobReady.cvOnboarding = false;
    expect((await POST(req(file("cv.pdf", "application/pdf", PDF)))).status).toBe(404);
    flags.jobReady.cvOnboarding = true;
    flags.topics.enabled = false;
    expect((await POST(req(file("cv.pdf", "application/pdf", PDF)))).status).toBe(404);
    expect(resume.saveUserResume).not.toHaveBeenCalled();
  });
});

describe("validation", () => {
  const cases: [string, unknown][] = [
    ["no file", null],
    ["a .txt file", file("cv.txt", "text/plain", [0x68, 0x69])],
    ["a legacy .doc file", file("cv.doc", "application/msword", [0xd0, 0xcf, 0x11])],
    ["an oversize file", file("cv.pdf", "application/pdf", PDF, 6 * 1024 * 1024)],
    ["a pdf name with zip bytes", file("cv.pdf", "application/pdf", ZIP)],
    ["a docx name with pdf bytes", file("cv.docx", "", PDF)],
  ];
  it.each(cases)("rejects %s with 400 and stores nothing", async (_n, f) => {
    const res = await POST(req(f));
    expect(res.status).toBe(400);
    expect((await res.json()).error).toEqual(expect.any(String));
    expect(resume.saveUserResume).not.toHaveBeenCalled();
    expect(parser.parseResumeFile).not.toHaveBeenCalled();
    expect(state.startUpload).not.toHaveBeenCalled();
  });

  it("rejects an unreadable file with 400 and stores nothing", async () => {
    parser.parseResumeFile.mockRejectedValue(new Error("scanned"));
    const res = await POST(req(file("cv.pdf", "application/pdf", PDF)));
    expect(res.status).toBe(400);
    expect(resume.saveUserResume).not.toHaveBeenCalled();
  });

  it.each([
    ["pdf", file("My CV.pdf", "application/pdf", PDF)],
    ["docx", file("cv.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", ZIP)],
  ])("stores extracted text only for a valid %s", async (_n, f) => {
    const res = await POST(req(f));
    expect(res.status).toBe(200);
    expect(resume.saveUserResume).toHaveBeenCalledTimes(1);
    const [uid, input] = resume.saveUserResume.mock.calls[0];
    expect(uid).toBe(UID);
    expect(input).toMatchObject({ resumeText: SECRET, resumeFileName: (f as { name: string }).name, source: "home", sizeBytes: (f as { size: number }).size });
    expect(input.contentHash).toMatch(/^[0-9a-f]{64}$/);
    expect(Object.keys(input).sort()).toEqual(["contentHash", "resumeFileName", "resumeText", "sizeBytes", "source"]);
  });
});

describe("planning", () => {
  it("plans topics, creates the subject and returns the view", async () => {
    const res = await POST(req(file("cv.pdf", "application/pdf", PDF)));
    expect(res.status).toBe(200);
    expect((await res.json()).view.hasCv).toBe(true);
    const plan = state.savePlan.mock.calls[0];
    expect(plan[0]).toBe(UID);
    expect(plan[1]).toMatchObject({ status: "planned", subjectId: "subj1" });
    expect(plan[1].items.map((i: { cvKey: string; status: string }) => [i.cvKey, i.status])).toEqual([
      ["react", "pending"],
      ["aws", "pending"],
    ]);
    expect(topics.ensureCvSubject).toHaveBeenCalledWith(UID);
  });

  it("marks tombstoned keys skipped when planning", async () => {
    state.getDismissedCvKeys.mockResolvedValue(["react"]);
    await POST(req(file("cv.pdf", "application/pdf", PDF)));
    const items = state.savePlan.mock.calls[0][1].items;
    expect(items.find((i: { cvKey: string }) => i.cvKey === "react").status).toBe("skipped");
    expect(items.find((i: { cvKey: string }) => i.cvKey === "aws").status).toBe("pending");
  });

  it("keeps the CV and saves a plan_failed plan when the AI cannot be reached", async () => {
    llm.generateJsonText.mockRejectedValue(new Error("AI provider unavailable"));
    const res = await POST(req(file("cv.pdf", "application/pdf", PDF)));
    expect(res.status).toBe(200);
    expect(resume.saveUserResume).toHaveBeenCalledTimes(1);
    expect(state.savePlan.mock.calls[0][1]).toMatchObject({ status: "plan_failed", items: [] });
  });

  it("keeps the CV and returns 503 AI_BUDGET_REACHED when the budget runs out mid-request", async () => {
    const { AiBudgetError } = jest.requireActual("@/lib/ai/budget");
    llm.generateJsonText.mockRejectedValue(new AiBudgetError(new Date("2026-12-04T10:00:00Z")));
    const res = await POST(req(file("cv.pdf", "application/pdf", PDF)));
    expect(res.status).toBe(503);
    expect(await res.json()).toMatchObject({ code: "AI_BUDGET_REACHED" });
    expect(resume.saveUserResume).toHaveBeenCalledTimes(1);
    expect(state.savePlan).not.toHaveBeenCalled();
  });

  it("saves the CV and returns 503 with the view when AI is not configured", async () => {
    cfg.gemini.apiKey = "";
    const res = await POST(req(file("cv.pdf", "application/pdf", PDF)));
    expect(res.status).toBe(503);
    expect((await res.json()).view.hasCv).toBe(true);
    expect(resume.saveUserResume).toHaveBeenCalledTimes(1);
    expect(llm.generateJsonText).not.toHaveBeenCalled();
  });
});

describe("rate limiting", () => {
  it("returns 429 inside the cooldown without parsing or storing", async () => {
    state.startUpload.mockResolvedValue({ ok: false, reason: "cooldown", retryAfterSeconds: 12 });
    const res = await POST(req(file("cv.pdf", "application/pdf", PDF)));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toContain("12");
    expect(parser.parseResumeFile).not.toHaveBeenCalled();
    expect(resume.saveUserResume).not.toHaveBeenCalled();
    expect(state.startUpload).toHaveBeenCalledWith(UID);
  });

  it("returns 429 at the daily cap", async () => {
    state.startUpload.mockResolvedValue({ ok: false, reason: "daily_cap" });
    const res = await POST(req(file("cv.pdf", "application/pdf", PDF)));
    expect(res.status).toBe(429);
    expect((await res.json()).error).toMatch(/tomorrow/i);
  });
});

describe("logging", () => {
  it("never passes CV text or the file name to the logger on failures", async () => {
    llm.generateJsonText.mockRejectedValue(new Error("down"));
    await POST(req(file("jane-doe-cv.pdf", "application/pdf", PDF)));
    resume.saveUserResume.mockRejectedValue(new Error("mongo"));
    await POST(req(file("jane-doe-cv.pdf", "application/pdf", PDF)));
    parser.parseResumeFile.mockRejectedValue(new Error("bad"));
    await POST(req(file("jane-doe-cv.pdf", "application/pdf", PDF)));
    expect(mockLogError).toHaveBeenCalled();
    const logged = JSON.stringify(mockLogError.mock.calls.map((c) => c[2]));
    expect(logged).not.toContain("SECRET-CV-BODY");
    expect(logged).not.toContain("jane");
    expect(logged).toContain(UID);
  });
});
