/** @jest-environment node */
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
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
  interviewConfig: { maxResumeBytes: 1, gemini: { apiKey: "g" }, groq: { apiKey: "" } },
}));
jest.mock("@/lib/interview/resumeStore", () => ({ getUserResume: jest.fn() }));
jest.mock("@/lib/jobReady/llm", () => ({ generateJsonText: jest.fn() }));
jest.mock("@/lib/jobReady/stateStore", () => ({
  getState: jest.fn(),
  acquireLock: jest.fn(),
  releaseLock: jest.fn(),
  savePlan: jest.fn(),
  updateGeneration: jest.fn(),
  getDismissedCvKeys: jest.fn(),
}));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({
  ensureCvSubject: jest.fn(),
  listCvTopics: jest.fn(),
  insertCvTopic: jest.fn(),
}));
const mockReindex = jest.fn();
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: (...a: unknown[]) => mockReindex(...a) }));

import * as resumeMod from "@/lib/interview/resumeStore";
import * as llmMod from "@/lib/jobReady/llm";
import * as stateMod from "@/lib/jobReady/stateStore";
import * as topicMod from "@/lib/jobReady/cvTopicStore";
import { featureFlags } from "@/lib/featureFlags";
import { POST } from "../cv/generate/route";

// The daily AI limit is covered in lib/aiLimits and the *-limit tests; here it never blocks.
jest.mock("@/lib/aiLimits/guard", () => ({
  enforceAiLimit: jest.fn().mockResolvedValue({ exempt: true }),
  AiLimitError: class AiLimitError extends Error {},
  aiLimitResponse: jest.fn(),
  aiLimitActionResult: jest.fn(),
}));


const resume = resumeMod as unknown as Record<string, jest.Mock>;
const llm = llmMod as unknown as Record<string, jest.Mock>;
const state = stateMod as unknown as Record<string, jest.Mock>;
const topics = topicMod as unknown as Record<string, jest.Mock>;
const flags = featureFlags as unknown as { jobReady: { cvOnboarding: boolean } };

const UID = "507f1f77bcf86cd799439011";
const item = (key: string, status = "pending") => ({ cvKey: key, title: key.toUpperCase(), kind: "skill", status });
const doc = (status: string, items: ReturnType<typeof item>[]) => ({ generation: { status, resumeHash: "h", subjectId: "subj1", items } });

function lastUpdate() {
  const calls = state.updateGeneration.mock.calls;
  return calls[calls.length - 1];
}

beforeEach(() => {
  jest.resetAllMocks();
  flags.jobReady.cvOnboarding = true;
  mockAuth.mockResolvedValue({ user: { id: UID } });
  state.acquireLock.mockResolvedValue(true);
  state.getDismissedCvKeys.mockResolvedValue([]);
  state.updateGeneration.mockResolvedValue(undefined);
  state.releaseLock.mockResolvedValue(undefined);
  topics.ensureCvSubject.mockResolvedValue("subj1");
  topics.listCvTopics.mockResolvedValue([]);
  topics.insertCvTopic.mockImplementation(async (_u: string, _s: string, input: { cvKey: string }) => ({
    status: "inserted",
    topicId: `topic-${input.cvKey}`,
  }));
  resume.getUserResume.mockResolvedValue({ resumeFileName: "cv.pdf", resumeText: "STORED-CV", contentHash: "h", updatedAt: new Date() });
  llm.generateJsonText.mockResolvedValue(JSON.stringify({ summary: "S", bullets: ["a", "b"] }));
});

describe("auth and flags", () => {
  it("returns 401 without a session", async () => {
    mockAuth.mockResolvedValue(null);
    expect((await POST()).status).toBe(401);
    expect(state.getState).not.toHaveBeenCalled();
    expect(state.acquireLock).not.toHaveBeenCalled();
  });
  it("returns 404 when the flag is off", async () => {
    flags.jobReady.cvOnboarding = false;
    expect((await POST()).status).toBe(404);
    expect(state.getState).not.toHaveBeenCalled();
  });
});

describe("batching and insertion", () => {
  it("processes at most 3 pending items and inserts them as source:cv topics with cvKeys", async () => {
    state.getState.mockResolvedValue(doc("running", ["a", "b", "c", "d", "e"].map((k) => item(k))));
    const res = await POST();
    expect(res.status).toBe(200);
    expect(llm.generateJsonText).toHaveBeenCalledTimes(3);
    expect(topics.insertCvTopic).toHaveBeenCalledTimes(3);
    const [uid, subject] = topics.insertCvTopic.mock.calls[0];
    expect([uid, subject]).toEqual([UID, "subj1"]);
    const inputs = topics.insertCvTopic.mock.calls.map((c) => c[2]);
    expect(inputs.map((i: { cvKey: string }) => i.cvKey)).toEqual(["a", "b", "c"]);
    expect(inputs[0].html).toBe("<p>S</p><ul><li><p>a</p></li><li><p>b</p></li></ul>");
    const [, patch] = lastUpdate();
    expect(patch.status).toBe("running");
    expect(patch.items.filter((i: { status: string }) => i.status === "done")).toHaveLength(3);
    expect(patch.items.filter((i: { status: string }) => i.status === "pending")).toHaveLength(2);
    expect(state.releaseLock).toHaveBeenCalledWith(UID);
  });

  it("finishes as done when nothing is left", async () => {
    state.getState.mockResolvedValue(doc("running", [item("a")]));
    await POST();
    expect(lastUpdate()[1].status).toBe("done");
  });

  it("skips existing and tombstoned keys without calling the LLM", async () => {
    state.getState.mockResolvedValue(doc("running", [item("a"), item("b"), item("c")]));
    topics.listCvTopics.mockResolvedValue([{ cvKey: "a" }]);
    state.getDismissedCvKeys.mockResolvedValue(["b"]);
    await POST();
    expect(llm.generateJsonText).toHaveBeenCalledTimes(1);
    const inputs = topics.insertCvTopic.mock.calls.map((c) => c[2]);
    expect(inputs.map((i: { cvKey: string }) => i.cvKey)).toEqual(["c"]);
    const statuses = lastUpdate()[1].items.map((i: { cvKey: string; status: string }) => [i.cvKey, i.status]);
    expect(statuses).toEqual([["a", "skipped"], ["b", "skipped"], ["c", "done"]]);
  });

  it("does not insert when the AI call fails for every item", async () => {
    state.getState.mockResolvedValue(doc("running", [item("a")]));
    llm.generateJsonText.mockRejectedValue(new Error("down"));
    await POST();
    expect(topics.insertCvTopic).not.toHaveBeenCalled();
    expect(mockReindex).not.toHaveBeenCalled();
    expect(lastUpdate()[1].status).toBe("partial");
  });
});

describe("partial failure and retry", () => {
  it("keeps done topics, marks the failed item and ends partial", async () => {
    state.getState.mockResolvedValue(doc("running", [item("a"), item("b"), item("c")]));
    llm.generateJsonText
      .mockResolvedValueOnce(JSON.stringify({ summary: "", bullets: ["x"] }))
      .mockRejectedValueOnce(new Error("timeout"))
      .mockResolvedValueOnce(JSON.stringify({ summary: "", bullets: ["y"] }));
    await POST();
    const items = lastUpdate()[1].items.map((i: { cvKey: string; status: string }) => [i.cvKey, i.status]);
    expect(items).toEqual([["a", "done"], ["b", "failed"], ["c", "done"]]);
    expect(lastUpdate()[1].status).toBe("partial");
  });

  it("Try again resumes only the unfinished items", async () => {
    state.getState.mockResolvedValue(doc("partial", [item("a", "done"), item("b", "failed"), item("c", "skipped")]));
    await POST();
    expect(llm.generateJsonText).toHaveBeenCalledTimes(1);
    expect(topics.insertCvTopic.mock.calls.map((c) => c[2].cvKey)).toEqual(["b"]);
    const items = lastUpdate()[1].items.map((i: { cvKey: string; status: string }) => [i.cvKey, i.status]);
    expect(items).toEqual([["a", "done"], ["b", "done"], ["c", "skipped"]]);
    expect(lastUpdate()[1].status).toBe("done");
  });

  it("marks items failed when the insert throws", async () => {
    state.getState.mockResolvedValue(doc("running", [item("a")]));
    topics.insertCvTopic.mockRejectedValue(new Error("mongo"));
    await POST();
    expect(lastUpdate()[1].items[0].status).toBe("failed");
    expect(state.releaseLock).toHaveBeenCalled();
  });
});

describe("per-item persistence", () => {
  it("inserts each topic before the next LLM call and re-indexes once per batch", async () => {
    state.getState.mockResolvedValue(doc("running", [item("a"), item("b"), item("c")]));
    const order: string[] = [];
    llm.generateJsonText.mockImplementation(async () => {
      order.push("llm");
      return JSON.stringify({ summary: "", bullets: ["x"] });
    });
    topics.insertCvTopic.mockImplementation(async (_u: string, _s: string, input: { cvKey: string }) => {
      order.push(`insert-${input.cvKey}`);
      return { status: "inserted", topicId: `t-${input.cvKey}` };
    });
    await POST();
    expect(order).toEqual(["llm", "insert-a", "llm", "insert-b", "llm", "insert-c"]);
    expect(mockReindex).toHaveBeenCalledTimes(1);
    expect(mockReindex).toHaveBeenCalledWith(UID);
  });

  it("keeps topics already inserted when a later LLM call fails", async () => {
    state.getState.mockResolvedValue(doc("running", [item("a"), item("b")]));
    llm.generateJsonText
      .mockResolvedValueOnce(JSON.stringify({ summary: "", bullets: ["x"] }))
      .mockRejectedValueOnce(new Error("timeout"));
    await POST();
    expect(topics.insertCvTopic).toHaveBeenCalledTimes(1);
    expect(mockReindex).toHaveBeenCalledTimes(1);
  });
});

describe("re-planning", () => {
  it("re-plans from the stored CV text when the plan failed", async () => {
    state.getState.mockResolvedValue(doc("plan_failed", []));
    llm.generateJsonText.mockResolvedValue(JSON.stringify({ items: [{ title: "Go", kind: "skill" }] }));
    await POST();
    expect(llm.generateJsonText.mock.calls[0][1]).toContain("STORED-CV");
    expect(state.savePlan.mock.calls[0][1]).toMatchObject({ status: "planned", subjectId: "subj1" });
    expect(state.releaseLock).toHaveBeenCalledWith(UID);
  });

  it("plans from the stored CV when there is no generation yet (Create topics)", async () => {
    state.getState.mockResolvedValue({});
    llm.generateJsonText.mockResolvedValue(JSON.stringify({ items: [{ title: "Go" }] }));
    await POST();
    expect(state.savePlan).toHaveBeenCalledTimes(1);
    expect(state.acquireLock).not.toHaveBeenCalled();
  });

  it("stays plan_failed when the AI is still down", async () => {
    state.getState.mockResolvedValue(doc("plan_failed", []));
    llm.generateJsonText.mockRejectedValue(new Error("down"));
    const res = await POST();
    expect(res.status).toBe(200);
    expect(state.savePlan.mock.calls[0][1].status).toBe("plan_failed");
  });

  it("does nothing when there is neither a plan nor a stored CV", async () => {
    state.getState.mockResolvedValue(null);
    resume.getUserResume.mockResolvedValue(null);
    const res = await POST();
    expect(res.status).toBe(200);
    expect(llm.generateJsonText).not.toHaveBeenCalled();
    expect(state.savePlan).not.toHaveBeenCalled();
  });
});

describe("lock", () => {
  it("does not process when another request holds the lock", async () => {
    state.getState.mockResolvedValue(doc("running", [item("a")]));
    state.acquireLock.mockResolvedValue(false);
    const res = await POST();
    expect(res.status).toBe(200);
    expect(llm.generateJsonText).not.toHaveBeenCalled();
    expect(state.updateGeneration).not.toHaveBeenCalled();
    expect(state.releaseLock).not.toHaveBeenCalled();
  });

  it("scopes state reads and lock to the session user", async () => {
    state.getState.mockResolvedValue(doc("running", [item("a")]));
    await POST();
    expect(state.getState).toHaveBeenCalledWith(UID);
    expect(state.acquireLock).toHaveBeenCalledWith(UID);
    expect(state.updateGeneration.mock.calls[0][0]).toBe(UID);
  });
});
