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
jest.mock("@/lib/auth", () => ({
  auth: () => mockAuth(),
  authOptions: {},
}));
jest.mock("@/lib/rag/pipeline", () => ({ chat: jest.fn() }));
jest.mock("@/lib/rag/ingest", () => ({ ingestUrls: jest.fn() }));
jest.mock("@/lib/rag/config", () => ({
  ragConfig: { ingestSecret: "INGEST-SECRET-XYZ", upstash: {}, gemini: {}, groq: {} },
}));
jest.mock("@/lib/interview/resumeStore", () => ({ getUserResume: jest.fn(), saveUserResume: jest.fn() }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/rag/vectorStore", () => ({ vectorStoreStats: jest.fn() }));
jest.mock("next-auth", () => ({
  __esModule: true,
  CredentialsSignin: class extends Error {},
  default: () => ({
    handlers: {
      GET: jest.fn().mockRejectedValue(new Error("nextauth boom")),
      POST: jest.fn(),
    },
  }),
}));

import { NextRequest } from "next/server";
import { CHAT_FAILED } from "@/lib/ai/messages";
import { chat } from "@/lib/rag/pipeline";
import { ingestUrls } from "@/lib/rag/ingest";
import { getUserResume } from "@/lib/interview/resumeStore";
import { POST as chatPOST } from "../rag/chat/route";
import { POST as ingestPOST } from "../rag/ingest/route";
import { GET as resumeGET } from "../interview/resume/route";
import { GET as nextAuthGET } from "../auth/[...nextauth]/route";

// The daily AI limit is covered in lib/aiLimits and the *-limit tests; here it never blocks.
jest.mock("@/lib/aiLimits/guard", () => ({
  enforceAiUse: jest.fn().mockResolvedValue({ exempt: true }),
  AiLimitError: class AiLimitError extends Error {},
  aiLimitResponse: jest.fn(),
  aiLimitActionResult: jest.fn(),
}));


beforeEach(() => {
  jest.clearAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "user-1" } });
});

describe("api error logging", () => {
  it("rag/chat logs and keeps the 503 response", async () => {
    (chat as jest.Mock).mockRejectedValue(new Error("llm down"));
    const req = new NextRequest("http://x/api/rag/chat", {
      method: "POST",
      body: JSON.stringify({ message: "SECRET-NOTE-123" }),
    });
    const res = await chatPOST(req);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: CHAT_FAILED });
    expect(mockLogError).toHaveBeenCalledTimes(1);
    expect(mockLogError.mock.calls[0][0]).toBe("api/rag/chat");
    expect(mockLogError.mock.calls[0][2]).toMatchObject({ userId: "user-1", status: 503 });
    expect(JSON.stringify(mockLogError.mock.calls)).not.toContain("SECRET-NOTE-123");
  });

  it("rag/ingest logs a 500 without the secret", async () => {
    (ingestUrls as jest.Mock).mockRejectedValue(new Error("upstash down"));
    const req = new NextRequest("http://x/api/rag/ingest", {
      method: "POST",
      headers: { authorization: "Bearer INGEST-SECRET-XYZ" },
      body: JSON.stringify({ urls: ["http://a"] }),
    });
    const res = await ingestPOST(req);
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal server error" });
    expect(mockLogError.mock.calls[0][0]).toBe("api/rag/ingest");
    expect(JSON.stringify(mockLogError.mock.calls)).not.toContain("INGEST-SECRET-XYZ");
  });

  it("interview/resume returns 500 JSON and logs when the store rejects", async () => {
    (getUserResume as jest.Mock).mockRejectedValue(new Error("mongo down"));
    const res = await resumeGET();
    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "Internal server error" });
    expect(mockLogError.mock.calls[0][0]).toBe("api/interview/resume");
  });

  it("interview/resume success path is unchanged", async () => {
    (getUserResume as jest.Mock).mockResolvedValue(null);
    const res = await resumeGET();
    expect(await res.json()).toEqual({ resumeFileName: null });
    expect(mockLogError).not.toHaveBeenCalled();
  });

  it("nextauth wrapper logs then re-throws the original error", async () => {
    await expect(nextAuthGET({} as NextRequest, {} as never)).rejects.toThrow("nextauth boom");
    expect(mockLogError.mock.calls[0][0]).toBe("api/auth/nextauth");
  });
});
