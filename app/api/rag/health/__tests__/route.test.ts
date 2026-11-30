/** @jest-environment node */
const mockIsAdmin = jest.fn();
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: () => mockIsAdmin() }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn() }));
const mockStats = jest.fn();
jest.mock("@/lib/rag/vectorStore", () => ({ vectorStoreStats: (...a: unknown[]) => mockStats(...a) }));
const mockConfig = { upstash: { url: "u", token: "t" }, gemini: { apiKey: "k" }, groq: { apiKey: "" } };
jest.mock("@/lib/rag/config", () => ({
  ragConfig: {
    get upstash() { return mockConfig.upstash; },
    get gemini() { return mockConfig.gemini; },
    get groq() { return mockConfig.groq; },
  },
}));

import { GET } from "../route";

beforeEach(() => {
  jest.clearAllMocks();
  mockIsAdmin.mockResolvedValue(true);
  mockConfig.upstash.url = "u";
});

it("returns 401 for a non-admin and does not query the vector store", async () => {
  mockIsAdmin.mockResolvedValue(false);
  const res = await GET();
  expect(res.status).toBe(401);
  expect(mockStats).not.toHaveBeenCalled();
});

it("returns not_configured without secrets when env is missing", async () => {
  mockConfig.upstash.url = "";
  const body = await (await GET()).json();
  expect(body).toEqual({ status: "not_configured", configured: false });
});

it("returns counts when configured", async () => {
  mockStats.mockResolvedValue({ vectorCount: 10, pendingVectorCount: 1 });
  const body = await (await GET()).json();
  expect(body).toEqual({ status: "ok", configured: true, vectorCount: 10, pendingVectorCount: 1 });
});

it("returns 500 on failure", async () => {
  mockStats.mockRejectedValue(new Error("boom"));
  expect((await GET()).status).toBe(500);
});
