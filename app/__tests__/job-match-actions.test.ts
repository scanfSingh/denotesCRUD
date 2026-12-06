/** @jest-environment node */
const calls: string[] = [];
const getCurrentUserId = jest.fn();
const getTopics = jest.fn();
const createTopic = jest.fn();
jest.mock("@/app/actions", () => ({
  getCurrentUserId: (...a: unknown[]) => getCurrentUserId(...a),
  getTopics: (...a: unknown[]) => getTopics(...a),
  createTopic: (...a: unknown[]) => createTopic(...a),
}));
const enforceAiUse = jest.fn();
jest.mock("@/lib/aiLimits/guard", () => {
  class AiLimitError extends Error {
    code = "AI_LIMIT_REACHED";
  }
  return {
    AiLimitError,
    enforceAiUse: (...a: unknown[]) => enforceAiUse(...a),
    aiLimitActionResult: (e: Error) => ({ success: false, error: e.message, code: "AI_LIMIT_REACHED" }),
    aiBudgetActionResult: (e: Error) => ({ success: false, error: e.message, code: "AI_BUDGET_REACHED" }),
  };
});
jest.mock("@/lib/ai/budget", () => ({ AiBudgetError: class AiBudgetError extends Error {} }));
const generateJsonText = jest.fn();
jest.mock("@/lib/jobReady/llm", () => ({
  AiUnavailableError: class AiUnavailableError extends Error {},
  generateJsonText: (...a: unknown[]) => generateJsonText(...a),
}));
const getJobMatch = jest.fn();
const saveJobMatch = jest.fn();
jest.mock("@/lib/jobMatch/store", () => ({
  getJobMatch: (...a: unknown[]) => getJobMatch(...a),
  saveJobMatch: (...a: unknown[]) => saveJobMatch(...a),
}));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn().mockResolvedValue([]) }));
jest.mock("@/lib/interview/answerScoreStore", () => ({ getAnswerScoresForUser: jest.fn().mockResolvedValue([]) }));
const logError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => logError(...a), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn() } }));
const flags = { jobMatch: { enabled: true } };
jest.mock("@/lib/featureFlags", () => ({ get featureFlags() { return flags; } }));

import { AiLimitError } from "@/lib/aiLimits/guard";
import { AiBudgetError } from "@/lib/ai/budget";
import { analyzeJobDescription, addJobMatchGapsAsTopics, getLatestJobMatch } from "../job-match-actions";

const JD = "SECRET-JD-TEXT " + "a".repeat(300);
const MODEL = JSON.stringify({ role: "Dev", level: "mid", requiredSkills: ["React", "Kafka"], plan: ["Learn Kafka"] });

beforeEach(() => {
  jest.clearAllMocks();
  calls.length = 0;
  flags.jobMatch.enabled = true;
  getCurrentUserId.mockImplementation(async () => (calls.push("session"), "u1"));
  enforceAiUse.mockImplementation(async () => (calls.push("guard"), {}));
  generateJsonText.mockImplementation(async () => (calls.push("llm"), MODEL));
  getTopics.mockResolvedValue([{ title: "React" }]);
  saveJobMatch.mockImplementation(async (_u: string, s: object) => ({ ...s, createdAt: "t" }));
});

describe("analyzeJobDescription", () => {
  it("runs session, validation, guard, then exactly one LLM call; saves summary only", async () => {
    const res = await analyzeJobDescription(JD);
    expect(calls).toEqual(["session", "guard", "llm"]);
    expect(enforceAiUse).toHaveBeenCalledWith("u1", "cv");
    expect(generateJsonText).toHaveBeenCalledTimes(1);
    expect(res.success).toBe(true);
    const saved = saveJobMatch.mock.calls[0][1];
    expect(Object.keys(saved).sort()).toEqual(["gaps", "level", "matched", "plan", "requiredSkills", "role"]);
    expect(JSON.stringify(saveJobMatch.mock.calls)).not.toContain("SECRET-JD-TEXT");
    expect(saved.matched).toEqual([{ skill: "React", source: "topic" }]);
    expect(saved.gaps).toEqual([{ skill: "Kafka", reason: "missing" }]);
    expect(JSON.stringify(logError.mock.calls)).not.toContain("SECRET-JD-TEXT");
  });
  it("is disabled with the flag off and touches nothing", async () => {
    flags.jobMatch.enabled = false;
    expect(await analyzeJobDescription(JD)).toEqual({ success: false, error: "Disabled" });
    expect(getCurrentUserId).not.toHaveBeenCalled();
    expect(generateJsonText).not.toHaveBeenCalled();
    expect(await getLatestJobMatch()).toBeNull();
    expect(await addJobMatchGapsAsTopics()).toEqual({ success: false, error: "Disabled" });
  });
  it("rejects unauthenticated users before the guard", async () => {
    getCurrentUserId.mockResolvedValue(null);
    expect((await analyzeJobDescription(JD)).success).toBe(false);
    expect(enforceAiUse).not.toHaveBeenCalled();
  });
  it("rejects invalid length before the guard and the LLM", async () => {
    for (const bad of ["short", "a".repeat(8001), 7 as unknown as string]) {
      expect((await analyzeJobDescription(bad)).success).toBe(false);
    }
    expect(enforceAiUse).not.toHaveBeenCalled();
    expect(generateJsonText).not.toHaveBeenCalled();
  });
  it("returns the standard limit result without calling the LLM", async () => {
    enforceAiUse.mockRejectedValue(new (AiLimitError as unknown as new (m: string) => Error)("limit"));
    expect(await analyzeJobDescription(JD)).toMatchObject({ success: false, code: "AI_LIMIT_REACHED" });
    expect(generateJsonText).not.toHaveBeenCalled();
  });
  it("returns the standard budget result without calling the LLM", async () => {
    enforceAiUse.mockRejectedValue(new (AiBudgetError as unknown as new (m: string) => Error)("budget"));
    expect(await analyzeJobDescription(JD)).toMatchObject({ success: false, code: "AI_BUDGET_REACHED" });
    expect(generateJsonText).not.toHaveBeenCalled();
  });
  it("returns a clean error for malformed model output and saves nothing", async () => {
    generateJsonText.mockResolvedValue("garbage");
    const res = await analyzeJobDescription(JD);
    expect(res).toMatchObject({ success: false });
    expect(saveJobMatch).not.toHaveBeenCalled();
  });
});

describe("addJobMatchGapsAsTopics", () => {
  const gaps = Array.from({ length: 12 }, (_, i) => ({ skill: `Skill ${i}`, reason: "missing" }));
  it("rejects unauthenticated users", async () => {
    getCurrentUserId.mockResolvedValue(null);
    expect(await addJobMatchGapsAsTopics()).toEqual({ success: false, error: "Unauthorized" });
  });
  it("creates at most 10 topics from the saved gaps and skips existing titles", async () => {
    getJobMatch.mockResolvedValue({ gaps });
    getTopics.mockResolvedValue([{ title: "skill 0" }]);
    createTopic.mockResolvedValue({ success: true });
    const res = await addJobMatchGapsAsTopics();
    expect(res).toEqual({ success: true, added: 9, skipped: 1 });
    expect(createTopic).toHaveBeenCalledTimes(9);
    const fd = createTopic.mock.calls[0][0] as FormData;
    expect(fd.get("title")).toBe("Skill 1");
  });
  it("reports an error when there is no saved match", async () => {
    getJobMatch.mockResolvedValue(null);
    expect(await addJobMatchGapsAsTopics()).toMatchObject({ success: false });
    expect(createTopic).not.toHaveBeenCalled();
  });
});
