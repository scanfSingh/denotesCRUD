/** @jest-environment node */
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
jest.mock("@/lib/interview/config", () => ({
  interviewConfig: { maxResumeBytes: 5 * 1024 * 1024, gemini: { apiKey: "g" }, groq: { apiKey: "" } },
}));
jest.mock("@/lib/interview/resumeParser", () => ({ parseResumeFile: jest.fn().mockResolvedValue({ text: "cv text" }) }));
jest.mock("@/lib/interview/resumeStore", () => ({
  saveUserResume: jest.fn(),
  getUserResume: jest.fn().mockResolvedValue({ resumeText: "cv text", contentHash: "h" }),
}));
jest.mock("@/lib/jobReady/generation", () => ({ planCv: jest.fn(), runBatch: jest.fn() }));
jest.mock("@/lib/jobReady/stateStore", () => ({
  startUpload: jest.fn().mockResolvedValue({ ok: true }),
  getState: jest.fn(),
  acquireLock: jest.fn().mockResolvedValue(true),
  releaseLock: jest.fn(),
}));
jest.mock("@/lib/jobReady/view", () => ({
  isAiConfigured: () => true,
  isJobReadyEnabled: () => true,
  loadJobReadyView: jest.fn().mockResolvedValue({ phase: "x" }),
}));
jest.mock("@/lib/aiLimits/guard", () => {
  const actual = jest.requireActual("@/lib/aiLimits/guard");
  return { ...actual, enforceAiUse: jest.fn() };
});

import { NextRequest } from "next/server";
import { planCv, runBatch } from "@/lib/jobReady/generation";
import { getState, releaseLock } from "@/lib/jobReady/stateStore";
import { AiLimitError, aiLimitMessage, enforceAiUse } from "@/lib/aiLimits/guard";
import { POST as upload } from "../cv/route";
import { POST as generate } from "../cv/generate/route";
import { AiBudgetError } from "@/lib/ai/budget";

const enforce = enforceAiUse as jest.Mock;
const PDF = [0x25, 0x50, 0x44, 0x46, 0x2d, 0x31];
const uploadReq = () => {
  const file = { name: "cv.pdf", type: "application/pdf", size: PDF.length, arrayBuffer: async () => new Uint8Array(PDF).buffer };
  return { formData: async () => ({ get: () => file }) } as unknown as NextRequest;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "507f1f77bcf86cd799439011" } });
});

async function expectBlocked(res: Response) {
  expect(res.status).toBe(429);
  expect(res.headers.get("Retry-After")).toBeTruthy();
  expect(await res.json()).toMatchObject({ error: aiLimitMessage("cv"), code: "AI_LIMIT_REACHED", feature: "cv" });
}

describe("POST /api/job-ready/cv", () => {
  it("is blocked with 429 before planCv", async () => {
    enforce.mockRejectedValue(new AiLimitError("cv", 20, new Date(Date.now() + 1000)));
    await expectBlocked(await upload(uploadReq()));
    expect(enforce).toHaveBeenCalledWith("507f1f77bcf86cd799439011", "cv");
    expect(planCv).not.toHaveBeenCalled();
  });

  it("plans when allowed", async () => {
    enforce.mockResolvedValue({ limit: 20, used: 1, remaining: 19 });
    expect((await upload(uploadReq())).status).toBe(200);
    expect(planCv).toHaveBeenCalledTimes(1);
  });
});

describe("POST /api/job-ready/cv/generate", () => {
  it("is blocked before planCv and releases the lock", async () => {
    (getState as jest.Mock).mockResolvedValue(null);
    enforce.mockRejectedValue(new AiLimitError("cv", 20, new Date(Date.now() + 1000)));
    await expectBlocked(await generate());
    expect(planCv).not.toHaveBeenCalled();
    expect(releaseLock).toHaveBeenCalled();
  });

  it("is blocked before runBatch", async () => {
    (getState as jest.Mock).mockResolvedValue({ generation: { status: "generating" } });
    enforce.mockRejectedValue(new AiLimitError("cv", 20, new Date(Date.now() + 1000)));
    await expectBlocked(await generate());
    expect(runBatch).not.toHaveBeenCalled();
    expect(releaseLock).toHaveBeenCalled();
  });

  it("runs the batch when allowed", async () => {
    (getState as jest.Mock).mockResolvedValue({ generation: { status: "generating" } });
    enforce.mockResolvedValue({ limit: 20, used: 1, remaining: 19 });
    expect((await generate()).status).toBe(200);
    expect(runBatch).toHaveBeenCalledTimes(1);
  });
});

describe("budget reached", () => {
  const budgetErr = () => new AiBudgetError(new Date("2026-12-04T10:00:00Z"));
  async function expect503(res: Response) {
    expect(res.status).toBe(503);
    expect(Number(res.headers.get("Retry-After"))).toBeGreaterThan(0);
    expect(await res.json()).toMatchObject({ code: "AI_BUDGET_REACHED", error: expect.stringContaining("paused for the rest of the month") });
  }

  it("POST /cv returns 503 before planCv", async () => {
    enforce.mockRejectedValue(budgetErr());
    await expect503(await upload(uploadReq()));
    expect(planCv).not.toHaveBeenCalled();
  });

  it("POST /cv/generate returns 503 before planCv/runBatch and releases the lock", async () => {
    enforce.mockRejectedValue(budgetErr());
    (getState as jest.Mock).mockResolvedValue({ generation: { status: "planned", items: [] } });
    await expect503(await generate());
    expect(runBatch).not.toHaveBeenCalled();
    expect(releaseLock).toHaveBeenCalled();
  });
});
