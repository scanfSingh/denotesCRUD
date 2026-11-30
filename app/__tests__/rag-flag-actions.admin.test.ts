/** @jest-environment node */
const mockIsAdmin = jest.fn();
jest.mock("@/app/actions", () => ({
  isCurrentUserAdmin: () => mockIsAdmin(),
  getCurrentUserId: jest.fn().mockResolvedValue("u1"),
}));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
const mockRevalidate = jest.fn();
jest.mock("next/cache", () => ({ revalidatePath: (...a: unknown[]) => mockRevalidate(...a) }));

const mockReset = jest.fn().mockResolvedValue(undefined);
const mockStats = jest.fn().mockResolvedValue({ vectorCount: 3, pendingVectorCount: 0 });
jest.mock("@/lib/rag/vectorStore", () => ({
  resetVectorStore: (...a: unknown[]) => mockReset(...a),
  vectorStoreStats: (...a: unknown[]) => mockStats(...a),
  userNamespace: (id: string) => `user:${id}`,
}));
const mockIngest = jest.fn().mockResolvedValue({ requested: 1, fetched: 1, chunksStored: 2, failedUrls: [] });
jest.mock("@/lib/rag/ingest", () => ({
  ingestUrls: (...a: unknown[]) => mockIngest(...a),
  ingestUserContent: jest.fn(),
}));
const mockMongo = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: (...a: unknown[]) => mockMongo(...a) } }));
const mockSet = jest.fn().mockResolvedValue(undefined);
const mockClear = jest.fn().mockResolvedValue(undefined);
const mockGetFlags = jest.fn();
jest.mock("@/lib/featureFlagOverrides", () => ({
  getFeatureFlags: (...a: unknown[]) => mockGetFlags(...a),
  setFeatureFlagValue: (...a: unknown[]) => mockSet(...a),
  resetFeatureFlagValue: (...a: unknown[]) => mockClear(...a),
}));

import { adminIngestRagUrls, adminResetRagKnowledgeBase, getRagAdminStats } from "../rag-actions";
import { clearFeatureFlagOverride, getFeatureFlagDashboard, setFeatureFlagOverride } from "../feature-flags-actions";
import { featureFlags } from "@/lib/featureFlags";

beforeEach(() => {
  jest.clearAllMocks();
  mockIsAdmin.mockResolvedValue(true);
  mockGetFlags.mockResolvedValue(featureFlags);
});

describe("non-admin callers", () => {
  beforeEach(() => mockIsAdmin.mockResolvedValue(false));

  it("flag actions return Unauthorized and write nothing", async () => {
    expect(await getFeatureFlagDashboard()).toEqual({ success: false, error: "Unauthorized" });
    expect(await setFeatureFlagOverride("ragChat.enabled", true)).toEqual({ success: false, error: "Unauthorized" });
    expect(await clearFeatureFlagOverride("ragChat.enabled")).toEqual({ success: false, error: "Unauthorized" });
    expect(mockSet).not.toHaveBeenCalled();
    expect(mockClear).not.toHaveBeenCalled();
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it("RAG actions are refused and touch neither vector store nor ingest", async () => {
    await expect(getRagAdminStats()).rejects.toThrow("Unauthorized");
    expect(await adminIngestRagUrls(["https://a.test"])).toEqual({ success: false, error: "Unauthorized" });
    expect(await adminResetRagKnowledgeBase()).toEqual({ success: false, error: "Unauthorized" });
    expect(mockReset).not.toHaveBeenCalled();
    expect(mockIngest).not.toHaveBeenCalled();
    expect(mockMongo).not.toHaveBeenCalled();
  });
});

describe("admin callers", () => {
  it("setFeatureFlagOverride / clearFeatureFlagOverride write then revalidate the admin layout", async () => {
    expect(await setFeatureFlagOverride("ragChat.enabled", true)).toEqual({ success: true });
    expect(mockSet).toHaveBeenCalledWith("ragChat.enabled", true);
    expect(mockRevalidate).toHaveBeenCalledWith("/admin", "layout");
    mockRevalidate.mockClear();
    expect(await clearFeatureFlagOverride("ragChat.enabled")).toEqual({ success: true });
    expect(mockClear).toHaveBeenCalledWith("ragChat.enabled");
    expect(mockRevalidate).toHaveBeenCalledWith("/admin", "layout");
  });

  it("a failed flag write does not revalidate", async () => {
    mockSet.mockRejectedValueOnce(new Error("db"));
    expect((await setFeatureFlagOverride("ragChat.enabled", true)).success).toBe(false);
    expect(mockRevalidate).not.toHaveBeenCalled();
  });

  it("ingest revalidates the admin layout", async () => {
    const res = await adminIngestRagUrls([" https://a.test "]);
    expect(res.success).toBe(true);
    expect(mockIngest).toHaveBeenCalledWith(["https://a.test"]);
    expect(mockRevalidate).toHaveBeenCalledWith("/admin", "layout");
  });

  it("reset calls resetVectorStore exactly once with NO arguments (public namespace only) and never touches Mongo", async () => {
    expect(await adminResetRagKnowledgeBase()).toEqual({ success: true });
    expect(mockReset).toHaveBeenCalledTimes(1);
    expect(mockReset.mock.calls[0]).toEqual([]);
    expect(JSON.stringify(mockReset.mock.calls)).not.toContain("user:");
    expect(mockMongo).not.toHaveBeenCalled();
    expect(mockRevalidate).toHaveBeenCalledWith("/admin", "layout");
  });
});
