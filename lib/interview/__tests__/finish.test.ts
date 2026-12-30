/** @jest-environment node */
import { fakeSessions } from "../__testutils__/fakeSessions";

const mockDb = fakeSessions();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));
jest.mock("@/app/actions", () => ({ isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: { interview: { progressTracking: true, roundsPractice: false } },
}));
jest.mock("../generator", () => ({ generateFinalReport: jest.fn() }));
jest.mock("../answerScoreStore", () => ({ saveAnswerScores: jest.fn() }));
jest.mock("@/lib/jobReady/feedbackStore", () => ({ appendInterviewFeedback: jest.fn() }));
jest.mock("@/lib/ai/budget", () => ({
  ...jest.requireActual("@/lib/ai/budget"),
  getConfirmedProviders: jest.fn(),
}));
jest.mock("@/lib/aiLimits/guard", () => ({
  ...jest.requireActual("@/lib/aiLimits/guard"),
  enforceAiUse: jest.fn(),
}));

import { AiBudgetError, getConfirmedProviders } from "@/lib/ai/budget";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { logError } from "@/lib/logger";
import { appendInterviewFeedback } from "@/lib/jobReady/feedbackStore";
import { saveAnswerScores } from "../answerScoreStore";
import { AI_DEADLINE_MS } from "../finishConfig";
import { finishInterview } from "../finish";
import { generateFinalReport } from "../generator";
import { MESSAGES, scoringBudget, scoringFailed, scoringFailedAfterFree, scoringLimit } from "../messages";

const generate = generateFinalReport as jest.Mock;
const confirmed = getConfirmedProviders as jest.Mock;
const enforce = enforceAiUse as jest.Mock;
const saveScores = saveAnswerScores as jest.Mock;
const append = appendInterviewFeedback as jest.Mock;

const USER = "507f1f77bcf86cd799439011";
const OTHER = "507f1f77bcf86cd799439012";
const feedback = { summary: "ok", strengths: ["a"], improvements: ["b"], score: 8 };
const answerScores = [{ turn: 1, topic: "React", score: 4 }];
const turns = [{ question: "Q1", answer: "A1" }, { question: "Q2" }];
const NEXT_MONTH = new Date(Date.UTC(2026, 5, 1));

const add = (over: Record<string, unknown> = {}) => mockDb.add(USER, { turns, ...over });
const finish = (id: string, via: "live" | "report-tab" = "live") => finishInterview(USER, id, via);
const failure = async (id: string, via?: "live" | "report-tab") => {
  const outcome = await finish(id, via);
  if (outcome.kind !== "failed") throw new Error(`expected a failure, got ${outcome.kind}`);
  return outcome.failure;
};

beforeEach(() => {
  jest.useFakeTimers({ now: new Date("2026-05-10T10:00:00Z"), doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  mockDb.reset();
  [generate, confirmed, enforce, saveScores, append].forEach((m) => m.mockReset());
  (logError as jest.Mock).mockReset();
  generate.mockResolvedValue({ ok: true, report: { ...feedback, answerScores } });
  confirmed.mockResolvedValue({ ok: true, providers: ["gemini", "groq"] });
  enforce.mockRejectedValue(new AiLimitError("interview", 60, new Date()));
});
afterEach(() => jest.useRealTimers());

describe("a successful finish", () => {
  it("scores only the answered questions, inside the deadline, and stores the report", async () => {
    const id = add({ turns: [...turns.slice(0, 1), { question: "Q2", answer: " " }, { question: "Q3" }] });
    const outcome = await finish(id);
    expect(outcome).toMatchObject({ kind: "report", session: { feedback, status: "completed" } });
    const [input, options] = generate.mock.calls[0];
    expect(input.turns).toEqual([{ question: "Q1", answer: "A1" }]);
    expect(options).toEqual({ providers: ["gemini", "groq"], deadlineAt: Date.now() + AI_DEADLINE_MS });
    expect(mockDb.read(id)).toMatchObject({ status: "completed", feedback, scoringAttempts: 1 });
    expect(mockDb.read(id).feedback).not.toHaveProperty("answerScores");
  });

  it("works outside the daily limit and without a CV copy", async () => {
    const id = add({ resumeText: "", resumeFileName: "" });
    expect((await finish(id)).kind).toBe("report");
    expect(enforce).not.toHaveBeenCalled();
  });

  it("runs the side effects once, scores before CV feedback, and survives their failure", async () => {
    saveScores.mockRejectedValue(new Error("x"));
    append.mockRejectedValue(new Error("x"));
    const id = add();
    expect((await finish(id)).kind).toBe("report");
    expect(saveScores).toHaveBeenCalledWith(USER, id, [expect.objectContaining({ turnIndex: 0, score: 4 })], "real");
    expect(append).toHaveBeenCalledWith(USER, id);
    expect(saveScores.mock.invocationCallOrder[0]).toBeLessThan(append.mock.invocationCallOrder[0]);
  });

  it("keeps a practice interview as practice while rounds are switched off", async () => {
    const id = add({ mode: "practice", round: "hr", turns: [{ ...turns[0], bestScore: 9 }, turns[1]] });
    await finish(id, "report-tab");
    expect(generate.mock.calls[0][0]).toMatchObject({ mode: "practice", round: "hr" });
    expect(mockDb.read(id).mode).toBe("practice");
    expect(saveScores).toHaveBeenCalledWith(USER, id, [expect.objectContaining({ score: 9 })], "practice");
  });

  it("includes an answer saved between the read and the claim", async () => {
    const id = add();
    confirmed.mockImplementation(async () => {
      mockDb.patch(id, { "turns.1.answer": "A2" });
      return { ok: true, providers: ["gemini"] };
    });
    await finish(id);
    expect(generate.mock.calls[0][0].turns).toHaveLength(2);
  });
});

describe("exclusion from the verdict", () => {
  const old = { schemaVersion: undefined };

  it("applies only without the start marker and from the Report tab", async () => {
    const cases: [Record<string, unknown>, "live" | "report-tab", boolean][] = [
      [old, "report-tab", true],
      [old, "live", false],
      [{}, "report-tab", false],
      [{}, "live", false],
    ];
    for (const [over, via, excluded] of cases) {
      saveScores.mockClear();
      const id = add(over);
      const outcome = await finish(id, via);
      expect("excludedFromVerdict" in mockDb.read(id)).toBe(excluded);
      expect(outcome.kind === "report" && outcome.session.excludedFromVerdict === true).toBe(excluded);
      expect(saveScores.mock.calls[0][4]).toEqual(excluded ? { excludedFromVerdict: true } : undefined);
    }
  });
});

describe("the minimum number of answers", () => {
  const answers = (n: number) => [
    ...Array.from({ length: n }, (_, i) => ({ question: `Q${i}`, answer: `A${i}` })),
    { question: "blank", answer: "  " },
    { question: "open" },
  ];
  const old = { schemaVersion: undefined };

  it.each<[string, Record<string, unknown>, boolean]>([
    ["4 answers of 5", { turns: answers(4), minAnswersForVerdict: 5 }, true],
    ["5 answers of 5", { turns: answers(5), minAnswersForVerdict: 5 }, false],
    ["1 answer of 5", { turns: answers(1), minAnswersForVerdict: 5 }, true],
    ["3 answers with a stored minimum of 3", { turns: answers(3), minAnswersForVerdict: 3 }, false],
    ["5 answers with a stored minimum of 7", { turns: answers(5), minAnswersForVerdict: 7 }, true],
    ["1 answer without a stored minimum", { turns: answers(1) }, false],
    ["a short practice interview", { turns: answers(1), minAnswersForVerdict: 5, mode: "practice" }, false],
  ])("%s: left out is decided by the session, for every way to finish", async (_name, over, excluded) => {
    for (const via of ["live", "report-tab"] as const) {
      saveScores.mockClear();
      const id = add(over);
      const outcome = await finish(id, via);
      expect(outcome).toMatchObject({ kind: "report", session: { feedback } });
      expect(outcome.kind === "report" && outcome.session.excludedFromVerdict === true).toBe(excluded);
      expect("excludedFromVerdict" in mockDb.read(id)).toBe(excluded);
      expect(saveScores.mock.calls[0][4]).toEqual(excluded ? { excludedFromVerdict: true } : undefined);
    }
  });

  it("keeps the earlier rule for sessions from before the start marker", async () => {
    const [live, tab] = [add({ ...old, turns: answers(1) }), add({ ...old, turns: answers(6) })];
    await finish(live);
    await finish(tab, "report-tab");
    expect(mockDb.read(live)).not.toHaveProperty("excludedFromVerdict");
    expect(mockDb.read(tab).excludedFromVerdict).toBe(true);
  });

  it("counts an answer saved just before the scoring starts", async () => {
    const id = add({ turns: answers(4), minAnswersForVerdict: 5 });
    confirmed.mockImplementation(async () => {
      mockDb.patch(id, { "turns.5.answer": "late" });
      return { ok: true, providers: ["gemini"] };
    });
    await finish(id);
    expect(mockDb.read(id)).not.toHaveProperty("excludedFromVerdict");
  });

  it("still closes an interview without answers", async () => {
    expect(await finish(add({ turns: answers(0), minAnswersForVerdict: 5 }))).toEqual({ kind: "closed" });
  });
});

describe("already finished, empty or unknown", () => {
  it("returns the stored report without any AI, limit or budget call", async () => {
    const id = add({ status: "completed", feedback });
    expect(await finish(id)).toMatchObject({ kind: "report", session: { feedback } });
    expect(await finish(add({ status: "completed", endedWithoutAnswers: true }))).toEqual({ kind: "closed" });
    [generate, enforce, confirmed, saveScores, append].forEach((m) => expect(m).not.toHaveBeenCalled());
  });

  it("closes an interview without answers from the page, not from the Report tab", async () => {
    const id = add({ turns: [{ question: "Q1", answer: " " }] });
    expect(await failure(id, "report-tab")).toMatchObject({ code: "NO_ANSWERS", error: MESSAGES.noAnswers });
    expect(mockDb.read(id).status).toBe("in_progress");
    expect(await finish(id)).toEqual({ kind: "closed" });
    expect(mockDb.read(id)).not.toHaveProperty("feedback");
    expect(generate).not.toHaveBeenCalled();
  });

  it("reports a failed close with its own text", async () => {
    mockDb.failNext("updateOne");
    expect(await failure(add({ turns: [{ question: "Q1" }] }))).toMatchObject({
      code: "CLOSE_FAILED",
      error: MESSAGES.closeFailed,
    });
  });

  it("does not find another user's interview", async () => {
    const id = mockDb.add(OTHER, { turns });
    const before = mockDb.read(id);
    expect(await failure(id)).toMatchObject({ code: "NOT_FOUND", error: "Interview not found" });
    expect(mockDb.read(id)).toEqual(before);
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("attempts", () => {
  it("stores the attempt before the request is sent and keeps it after a failure or a crash", async () => {
    const id = add();
    generate.mockImplementationOnce(async () => {
      expect(mockDb.read(id)).toMatchObject({ scoringAttempts: 1, scoringClaim: { startedAt: new Date() } });
      return { ok: false, requestSent: true };
    });
    expect(await failure(id)).toMatchObject({ code: "SCORING_FAILED", error: scoringFailed(1), answeredCount: 1, stage: "scoring" });
    generate.mockRejectedValueOnce(new Error("GEMINI_API_KEY SECRET"));
    expect((await failure(id)).error).toBe(scoringFailed(1));
    const doc = mockDb.read(id);
    expect(doc).toMatchObject({ status: "in_progress", scoringAttempts: 2, turns });
    expect(doc).not.toHaveProperty("scoringClaim");
    expect(doc).not.toHaveProperty("feedback");
    expect((await finish(id)).kind).toBe("report");
  });

  it("gives the attempt back when no request was sent", async () => {
    const id = add();
    generate.mockResolvedValue({ ok: false, requestSent: false });
    expect((await failure(id)).error).toBe(scoringFailed(1));
    expect(mockDb.read(id).scoringAttempts).toBe(0);
  });

  it("says so after the third used attempt; the fourth goes through the daily limit once", async () => {
    const id = add({ scoringAttempts: 2 });
    generate.mockResolvedValue({ ok: false, requestSent: true });
    expect((await failure(id)).error).toBe(scoringFailedAfterFree(1));
    expect(enforce).not.toHaveBeenCalled();
    enforce.mockResolvedValue({ exempt: true });
    generate.mockResolvedValue({ ok: true, report: feedback });
    expect((await finish(id)).kind).toBe("report");
    expect(enforce).toHaveBeenCalledTimes(1);
    expect(enforce).toHaveBeenCalledWith(USER, "interview");
  });

  it.each([
    ["daily limit", () => new AiLimitError("interview", 60, new Date()), "AI_LIMIT_REACHED", scoringLimit(1)],
    ["monthly cap", () => new AiBudgetError(), "AI_BUDGET_REACHED", scoringBudget(1, NEXT_MONTH)],
    ["unreadable counter", () => new Error("db down"), "SCORING_FAILED", scoringFailed(1)],
  ])("a later try refused by the %s changes nothing", async (_name, error, code, text) => {
    const id = add({ scoringAttempts: 3 });
    enforce.mockRejectedValue(error());
    expect(await failure(id)).toMatchObject({ code, error: text, answeredCount: 1 });
    expect(mockDb.read(id)).toMatchObject({ scoringAttempts: 3, status: "in_progress", turns });
    expect(mockDb.read(id)).not.toHaveProperty("scoringClaim");
    expect(generate).not.toHaveBeenCalled();
  });

  it.each([
    ["over-cap", "AI_BUDGET_REACHED", scoringBudget(1, NEXT_MONTH)],
    ["unreadable", "SCORING_FAILED", scoringFailed(1)],
    ["none", "SCORING_FAILED", scoringFailed(1)],
  ])("no confirmed provider (%s) writes nothing", async (reason, code, text) => {
    const id = add();
    const before = mockDb.read(id);
    confirmed.mockResolvedValue({ ok: false, reason });
    expect(await failure(id)).toMatchObject({ code, error: text });
    expect(mockDb.read(id)).toEqual(before);
    expect(generate).not.toHaveBeenCalled();
  });
});

describe("two finishes", () => {
  it("at once give one scoring, one report and one set of side effects", async () => {
    const id = add();
    let reply: (value: unknown) => void = () => {};
    generate.mockReturnValue(new Promise((resolve) => (reply = resolve)));
    const both = [finish(id), finish(id, "report-tab")];
    const second = await Promise.race(both);
    expect(second).toMatchObject({
      kind: "failed",
      failure: { code: "SCORING_IN_PROGRESS", error: MESSAGES.scoringInProgress },
    });
    reply({ ok: true, report: { ...feedback, answerScores } });
    expect((await Promise.all(both)).map((o) => o.kind).sort()).toEqual(["failed", "report"]);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(saveScores).toHaveBeenCalledTimes(1);
    expect(append).toHaveBeenCalledTimes(1);

    generate.mockResolvedValue({ ok: true, report: { ...feedback, score: 1 } });
    expect(await finish(id)).toMatchObject({ kind: "report", session: { feedback } });
    expect(generate).toHaveBeenCalledTimes(1);
  });

  it("a refused store returns the first report and runs no side effects", async () => {
    const id = add();
    const first = { ...feedback, score: 3 };
    generate.mockImplementation(async () => {
      mockDb.patch(id, { status: "completed", feedback: first });
      return { ok: true, report: feedback };
    });
    expect(await finish(id)).toMatchObject({ kind: "report", session: { feedback: first } });
    expect(mockDb.read(id).feedback).toEqual(first);
    expect(saveScores).not.toHaveBeenCalled();
    expect(append).not.toHaveBeenCalled();
  });
});

it("a failed read or write gives the general text and logs no content", async () => {
  const id = add();
  mockDb.failNext("findOne");
  expect((await failure(id)).error).toBe(scoringFailed());
  mockDb.failNext("findOneAndUpdate");
  expect((await failure(id)).error).toBe(scoringFailed(1));
  for (const call of (logError as jest.Mock).mock.calls) {
    expect(Object.keys(call[2]).sort()).toEqual(["operation", "sessionId", "userId"]);
  }
});
