/** @jest-environment node */
import { fakeSessions } from "@/lib/interview/__testutils__/fakeSessions";

const mockDb = fakeSessions();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn(), isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockFlags = { interview: { progressTracking: true, roundsPractice: true, finishRecovery: false } };
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { interview: { progressTracking: true, roundsPractice: true } } }));
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: async () => mockFlags }));
jest.mock("@/lib/interview/generator", () => ({
  generateInterviewTurn: jest.fn(),
  generateAnswerFeedback: jest.fn(),
  generateFinalReport: jest.fn(),
}));
jest.mock("@/lib/interview/answerScoreStore", () => ({
  saveAnswerScores: jest.fn(),
  getAnswerScoresForSession: async () => [],
}));
jest.mock("@/lib/jobReady/feedbackStore", () => ({ appendInterviewFeedback: jest.fn() }));
jest.mock("@/lib/interview/insightsGenerator", () => ({ generateLearningInsights: jest.fn() }));
jest.mock("@/lib/interview/insightsStore", () => ({ getUserInsights: jest.fn(), saveUserInsights: jest.fn() }));
jest.mock("@/lib/ai/budget", () => ({
  ...jest.requireActual("@/lib/ai/budget"),
  getConfirmedProviders: jest.fn(),
}));
jest.mock("@/lib/aiLimits/guard", () => ({
  ...jest.requireActual("@/lib/aiLimits/guard"),
  enforceAiUse: jest.fn(),
}));

import { getCurrentUserId } from "../actions";
import { AiBudgetError, getConfirmedProviders } from "@/lib/ai/budget";
import { AiLimitError, enforceAiUse } from "@/lib/aiLimits/guard";
import { interviewConfig } from "@/lib/interview/config";
import { generateAnswerFeedback, generateFinalReport, generateInterviewTurn } from "@/lib/interview/generator";
import {
  MESSAGES,
  questionBudget,
  questionFailed,
  questionLimit,
  retryBudget,
  retryLimit,
  scoringFailed,
} from "@/lib/interview/messages";
import * as interviewActions from "../interview-actions";

const {
  closePastInterview,
  endInterviewEarly,
  finishPastInterview,
  getMyInterviewDetail,
  getMyInterviewSessions,
  retryInterviewAnswer,
  submitInterviewAnswer,
} = interviewActions;

const signedIn = getCurrentUserId as jest.Mock;
const enforce = enforceAiUse as jest.Mock;
const confirmed = getConfirmedProviders as jest.Mock;
const ask = generateInterviewTurn as jest.Mock;
const check = generateAnswerFeedback as jest.Mock;
const report = generateFinalReport as jest.Mock;
const paid = [enforce, confirmed, ask, check, report];

const USER = "507f1f77bcf86cd799439011";
const OTHER = "507f1f77bcf86cd799439012";
const feedback = { summary: "ok", strengths: ["a"], improvements: ["b"], score: 8 };
const fb = (score: number) => ({ score, right: ["r"], missing: [], strong: [] });
const open = [{ question: "Q1", answer: "A1" }, { question: "Q2" }];
const timeUp = { createdAt: new Date(Date.now() - 3_600_000) };
const liveClaim = () => ({ scoringClaim: { token: "t", startedAt: new Date() } });
const limit = () => new AiLimitError("interview", 60, new Date());
const cap = () => new AiBudgetError(new Date("2026-04-10T00:00:00Z"));
const MAY = new Date(Date.UTC(2026, 4, 1));

const add = (over: Record<string, unknown> = {}) => mockDb.add(USER, { turns: open, ...over });

beforeEach(() => {
  mockDb.reset();
  [signedIn, ...paid].forEach((m) => m.mockReset());
  signedIn.mockResolvedValue(USER);
  enforce.mockResolvedValue({ exempt: true });
  confirmed.mockResolvedValue({ ok: true, providers: ["gemini"] });
  ask.mockResolvedValue({ type: "question", question: "Q3" });
  report.mockResolvedValue({ ok: true, report: feedback });
});

describe("answers are saved first", () => {
  it("stores the answer before the limit check and the AI call", async () => {
    const id = add();
    enforce.mockImplementation(async () => {
      expect(mockDb.read(id).turns[1].answer).toBe("A2");
      return { exempt: true };
    });
    const res = await submitInterviewAnswer(id, { text: " A2 ", turnIndex: 1 });
    expect(res).toEqual({ success: true, done: false, question: "Q3" });
    expect(enforce).toHaveBeenCalledTimes(1);
    expect(mockDb.read(id).turns).toEqual([open[0], { question: "Q2", answer: "A2" }, { question: "Q3" }]);
  });

  it.each([
    ["daily limit", () => enforce.mockRejectedValue(limit()), "AI_LIMIT_REACHED", questionLimit()],
    ["monthly cap", () => enforce.mockRejectedValue(cap()), "AI_BUDGET_REACHED", questionBudget(2, MAY)],
    ["AI failure", () => ask.mockRejectedValue(new Error("Check GEMINI_API_KEY")), "QUESTION_FAILED", questionFailed()],
    ["report in place of a question", () => ask.mockResolvedValue({ type: "feedback", ...feedback }), "QUESTION_FAILED", questionFailed()],
    ["failed write", () => ask.mockImplementation(async () => {
      mockDb.failNext("updateOne");
      return { type: "question", question: "Q3" };
    }), "QUESTION_FAILED", questionFailed()],
  ])("keeps the answer after a %s, and trying again asks only for the question", async (_name, arrange, code, error) => {
    const id = add();
    arrange();
    const answer = { text: "A2", turnIndex: 1 };
    expect(await submitInterviewAnswer(id, answer)).toEqual({
      success: false, code, error, stage: "question", answerSaved: true, answeredCount: 2,
    });
    const after = mockDb.read(id);
    expect(after).toMatchObject({ status: "in_progress", turns: [open[0], { question: "Q2", answer: "A2" }] });

    enforce.mockResolvedValue({ exempt: true });
    ask.mockResolvedValue({ type: "question", question: "Q3" });
    expect(await submitInterviewAnswer(id, answer)).toMatchObject({ success: true, question: "Q3" });
    expect(mockDb.read(id).turns.slice(0, 2)).toEqual(after.turns);
  });

  it("asks to send again when the save itself fails, without technical text", async () => {
    const id = add();
    mockDb.failNext("findOneAndUpdate", new Error("mongodb://host failed"));
    expect(await submitInterviewAnswer(id, { text: "A2", turnIndex: 1 })).toEqual({
      success: false, code: "ANSWER_NOT_SAVED", error: MESSAGES.sendFailed,
    });
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("finishing with the last answer", () => {
  beforeEach(() => enforce.mockRejectedValue(limit()));

  it("scores at the daily limit when the time is up, including that answer", async () => {
    const id = add({ ...timeUp, schemaVersion: undefined });
    expect(await submitInterviewAnswer(id, { text: "A2", turnIndex: 1 })).toEqual({ success: true, done: true, feedback, detail: expect.objectContaining({ id, feedback }) });
    expect(report.mock.calls[0][0].turns).toHaveLength(2);
    expect(mockDb.read(id)).not.toHaveProperty("excludedFromVerdict");
    expect(ask).not.toHaveBeenCalled();
  });

  it("scores at the daily limit when the turn ceiling is reached", async () => {
    const turns = Array.from({ length: interviewConfig.maxTurns }, (_, i) => ({ question: `Q${i}`, answer: "a" }));
    delete (turns[turns.length - 1] as { answer?: string }).answer;
    const id = add({ turns });
    expect(await submitInterviewAnswer(id, { text: "z", turnIndex: turns.length - 1 })).toMatchObject({ done: true });
  });

  it("a scoring failure says the answer is saved; the same text again finishes", async () => {
    const id = add(timeUp);
    report.mockResolvedValueOnce({ ok: false, requestSent: true });
    const answer = { text: "A2", turnIndex: 1 };
    expect(await submitInterviewAnswer(id, answer)).toEqual({
      success: false, code: "SCORING_FAILED", error: scoringFailed(2), stage: "scoring", answerSaved: true, answeredCount: 2,
    });
    expect(await submitInterviewAnswer(id, answer)).toMatchObject({ success: true, done: true });
    expect(await submitInterviewAnswer(id, answer)).toEqual({ success: true, done: true, feedback, detail: expect.objectContaining({ id, feedback }) });
    expect(report).toHaveBeenCalledTimes(2);
  });
});

describe("an answer belongs to its question", () => {
  it.each([
    ["an answered question", { turnIndex: 0 }, {}, "MOVED_ON", MESSAGES.movedOn],
    ["an unknown question", { turnIndex: 5 }, {}, "MOVED_ON", MESSAGES.movedOn],
    ["a running scoring", { turnIndex: 1 }, liveClaim(), "ANSWER_BLOCKED_BY_SCORING", MESSAGES.answerBlocked],
    ["a finished interview", { turnIndex: 1 }, { status: "completed", feedback }, "ALREADY_FINISHED", MESSAGES.alreadyFinished],
  ])("is refused for %s and changes nothing", async (_name, at, over, code, error) => {
    const id = add(over);
    const before = mockDb.read(id);
    expect(await submitInterviewAnswer(id, { text: "other", ...at })).toEqual({ success: false, code, error });
    expect(mockDb.read(id)).toEqual(before);
    paid.forEach((m) => expect(m).not.toHaveBeenCalled());
  });

  it.each([-1, 1.5, 1000, NaN, "1", undefined, null, { $gt: 0 }])("refuses the index %p", async (turnIndex) => {
    const id = add();
    const before = mockDb.read(id);
    expect(await submitInterviewAnswer(id, { text: "x", turnIndex } as never)).toMatchObject({ code: "MOVED_ON" });
    expect(mockDb.read(id)).toEqual(before);
  });

  it.each(["", "  ", null, undefined, 5, {}, { text: 5, turnIndex: 1 }])("refuses the blank or wrong input %p", async (answer) => {
    const id = add();
    for (const send of [submitInterviewAnswer, retryInterviewAnswer]) {
      expect(await send(id, answer as never)).toMatchObject({ code: "EMPTY_ANSWER", error: "Enter an answer first" });
    }
  });

  it("the same text again returns the stored next question without an AI call", async () => {
    const id = add();
    expect(await submitInterviewAnswer(id, { text: "A1", turnIndex: 0 })).toEqual({
      success: true, done: false, question: "Q2",
    });
    paid.forEach((m) => expect(m).not.toHaveBeenCalled());
  });

  it("the same text again returns the stored practice feedback and levels", async () => {
    const id = add({
      mode: "practice",
      adaptive: true,
      turns: [{ ...open[0], level: "medium", feedback: fb(9), attempts: 1, bestScore: 9 }, { question: "Q2", level: "hard" }],
    });
    expect(await submitInterviewAnswer(id, { text: "A1", turnIndex: 0 })).toEqual({
      success: true, done: false, question: "Q2", feedback: fb(9), level: "medium", nextLevel: "hard", levelTrend: "harder",
    });
  });

  it("the same text during scoring is reported as saved", async () => {
    const id = add({ turns: [open[0]], ...liveClaim() });
    expect(await submitInterviewAnswer(id, { text: "A1", turnIndex: 0 })).toEqual({
      success: false, code: "SCORING_IN_PROGRESS", error: MESSAGES.scoringInProgress, stage: "scoring", answerSaved: true, answeredCount: 1,
    });
  });

  it("answers are accepted again after a failed scoring", async () => {
    const id = add();
    report.mockResolvedValue({ ok: false, requestSent: true });
    await endInterviewEarly(id);
    expect(await submitInterviewAnswer(id, { text: "A2", turnIndex: 1 })).toMatchObject({ success: true });
  });
});

describe("simultaneous requests", () => {
  it("two submits of one answer: one gets the next question, the other is told it is being prepared, one AI call", async () => {
    const id = add();
    let n = 0;
    ask.mockImplementation(async () => {
      n += 1;
      const question = `Next ${n}`;
      await new Promise((resolve) => setTimeout(resolve, 5));
      return { type: "question", question };
    });
    const answer = { text: "A2", turnIndex: 1 };
    const [a, b] = await Promise.all([submitInterviewAnswer(id, answer), submitInterviewAnswer(id, answer)]);
    const [won, lost] = a.success ? [a, b] : [b, a];
    expect(won).toEqual({ success: true, done: false, question: "Next 1" });
    expect(lost).toEqual({
      success: false, code: "QUESTION_FAILED", error: MESSAGES.questionPending, stage: "question", answerSaved: true, answeredCount: 2,
    });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(enforce).toHaveBeenCalledTimes(1);
    expect(mockDb.read(id).turns).toHaveLength(3);
  });

  it("a question that arrives after the finish is not added; the report is returned", async () => {
    const id = add();
    ask.mockImplementation(async () => {
      expect(await endInterviewEarly(id)).toMatchObject({ success: true });
      return { type: "question", question: "late" };
    });
    expect(await submitInterviewAnswer(id, { text: "A2", turnIndex: 1 })).toEqual({ success: true, done: true, feedback, detail: expect.objectContaining({ id, feedback }) });
    expect(mockDb.read(id).turns).toHaveLength(2);
  });
});

describe("pages loaded before answers named their question", () => {
  it("a plain string is saved to the open question", async () => {
    const id = add();
    expect(await submitInterviewAnswer(id, "A2")).toMatchObject({ success: true, question: "Q3" });
    expect(mockDb.read(id).turns[1].answer).toBe("A2");
  });

  it("a plain string never overwrites and is refused with an error text", async () => {
    const id = add({ turns: [open[0]] });
    expect(await submitInterviewAnswer(id, "other")).toMatchObject({ success: false, error: MESSAGES.movedOn });
    expect(mockDb.read(id).turns).toEqual([open[0]]);
  });

  it("the actions keep their number of parameters", () => {
    expect(submitInterviewAnswer.length).toBe(2);
    expect(retryInterviewAnswer.length).toBe(2);
    expect(endInterviewEarly.length).toBe(1);
  });
});

describe("practice retry", () => {
  const turns = [{ ...open[0], feedback: fb(5), attempts: 1, bestScore: 5 }, { question: "Q2" }];
  const practice = (over: Record<string, unknown> = {}) => add({ mode: "practice", turns, ...over });
  const again = { text: "better", turnIndex: 0 };

  it.each([
    ["daily limit", limit, { code: "AI_LIMIT_REACHED", error: retryLimit(), stage: "retry" }],
    ["monthly cap", cap, { code: "AI_BUDGET_REACHED", error: retryBudget(MAY), stage: "retry" }],
    ["AI failure", () => new Error("GROQ_API_KEY"), { code: "RETRY_FAILED", error: MESSAGES.retryFailed }],
  ])("a %s keeps the earlier answer and feedback", async (_name, error, expected) => {
    const id = practice();
    const before = mockDb.read(id);
    enforce.mockRejectedValue(error());
    expect(await retryInterviewAnswer(id, again)).toEqual({ success: false, ...expected });
    expect(mockDb.read(id)).toEqual(before);
  });

  it.each([
    ["another question", { text: "x", turnIndex: 1 }, {}, "MOVED_ON"],
    ["a question that was passed", again, { turns: [turns[0], { question: "Q2", answer: "A2" }] }, "MOVED_ON"],
    ["a running scoring", again, liveClaim(), "ANSWER_BLOCKED_BY_SCORING"],
    ["a finished interview", again, { status: "completed", feedback }, "ALREADY_FINISHED"],
    ["an interview whose time is up", again, timeUp, "TIME_UP"],
    ["a real interview", again, { mode: "real" }, "NOT_RETRYABLE"],
  ])("is refused before any AI call for %s", async (_name, answer, over, code) => {
    const id = practice(over);
    expect(await retryInterviewAnswer(id, answer)).toMatchObject({ success: false, code });
    paid.forEach((m) => expect(m).not.toHaveBeenCalled());
  });

  it("changes only its own question, and only one of two at once is stored", async () => {
    const id = practice();
    check.mockImplementation(async (_q: string, text: string) => ({ feedback: fb(text === "one" ? 8 : 9) }));
    const results = await Promise.all(
      ["one", "two"].map((text) => retryInterviewAnswer(id, { text, turnIndex: 0 }))
    );
    expect(results.map((r) => r.success).sort()).toEqual([false, true]);
    expect(results.find((r) => !r.success)).toMatchObject({ code: "MOVED_ON" });
    expect(mockDb.read(id).turns[0].attempts).toBe(2);
    expect(mockDb.read(id).turns[1]).toEqual({ question: "Q2" });
  });

  it.each([
    ["finished", { status: "completed", feedback }, "ALREADY_FINISHED"],
    ["claimed for scoring", liveClaim(), "ANSWER_BLOCKED_BY_SCORING"],
  ])("is not stored when the interview was %s meanwhile", async (_name, change, code) => {
    const id = practice();
    check.mockImplementation(async () => {
      mockDb.patch(id, change);
      return { feedback: fb(9) };
    });
    expect(await retryInterviewAnswer(id, again)).toMatchObject({ success: false, code });
    expect(mockDb.read(id).turns).toEqual(turns);
  });
});

describe("Report tab", () => {
  it("finishes at the daily limit and returns the detail, also with the button flag off", async () => {
    enforce.mockRejectedValue(limit());
    const id = add({ ...timeUp, schemaVersion: undefined });
    const res = await finishPastInterview(id);
    expect(res).toMatchObject({ success: true, detail: { id, feedback, excludedFromVerdict: true } });
    expect(JSON.stringify(res)).not.toContain("CV-TEXT");
    expect(await finishPastInterview(id)).toEqual(res);
    expect(await getMyInterviewDetail(id)).toMatchObject({ excludedFromVerdict: true });
    expect(await endInterviewEarly(id)).toEqual({
      success: true, feedback, excludedFromVerdict: true, detail: expect.objectContaining({ id, feedback }),
    });
    expect(report).toHaveBeenCalledTimes(1);
    expect(enforce).not.toHaveBeenCalled();
  });

  it("reports missing answers and interviews already closed", async () => {
    expect(await finishPastInterview(add({ turns: [{ question: "Q1" }] }))).toMatchObject({ code: "NO_ANSWERS" });
    const closed = add({ status: "completed", endedWithoutAnswers: true });
    expect(await finishPastInterview(closed)).toEqual({ success: true, noAnswers: true });
  });

  it("closes an interview without answers, twice safely, with no AI, limit or budget call", async () => {
    const id = add({ turns: [{ question: "Q1", answer: " " }] });
    expect(await closePastInterview(id)).toEqual({ success: true });
    expect(await closePastInterview(id)).toEqual({ success: true });
    expect(mockDb.read(id)).toMatchObject({ status: "completed", endedWithoutAnswers: true });
    expect(mockDb.read(id)).not.toHaveProperty("feedback");
    paid.forEach((m) => expect(m).not.toHaveBeenCalled());
  });

  it("does not close when answers exist, when finished, or when the write fails", async () => {
    const answered = add();
    expect(await closePastInterview(answered)).toEqual({
      success: false, code: "ANSWERS_APPEARED", error: MESSAGES.answersAppeared, answeredCount: 1,
    });
    expect(mockDb.read(answered).status).toBe("in_progress");
    expect(await closePastInterview(add({ status: "completed", feedback }))).toMatchObject({
      code: "ALREADY_FINISHED", error: MESSAGES.alreadyFinishedClose,
    });
    mockDb.failNext("updateOne");
    expect(await closePastInterview(answered)).toEqual({
      success: false, code: "CLOSE_FAILED", error: MESSAGES.closeFailed,
    });
  });

  it("lists the number of saved answers without any interview text", async () => {
    mockDb.add(USER, {
      turns: [{ question: "Q1", answer: "A1" }, { question: "Q2", answer: "  " }, { question: "Q3" }],
      schemaVersion: undefined,
    });
    const list = await getMyInterviewSessions();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ answeredCount: 1, status: "in_progress" });
    expect(JSON.stringify(list)).not.toMatch(/A1|Q1|CV-TEXT/);
  });
});

describe("ownership and input", () => {
  const calls: [string, (id: string) => Promise<unknown>][] = [
    ["submitInterviewAnswer", (id) => submitInterviewAnswer(id, { text: "x", turnIndex: 1 })],
    ["submitInterviewAnswer (plain text)", (id) => submitInterviewAnswer(id, "x")],
    ["retryInterviewAnswer", (id) => retryInterviewAnswer(id, { text: "x", turnIndex: 0 })],
    ["endInterviewEarly", endInterviewEarly],
    ["finishPastInterview", finishPastInterview],
    ["closePastInterview", closePastInterview],
    ["continueInterview", (id) => interviewActions.continueInterview(id)],
  ];

  it.each(calls)("%s finds only the user's own interviews", async (_name, call) => {
    const foreign = mockDb.add(OTHER, { turns: open });
    const before = mockDb.read(foreign);
    for (const id of [foreign, "507f1f77bcf86cd799439099", "nope", "", null, 7, { $ne: null }]) {
      expect(await call(id as string)).toMatchObject({ success: false, code: "NOT_FOUND", error: "Interview not found" });
    }
    expect(mockDb.read(foreign)).toEqual(before);
    paid.forEach((m) => expect(m).not.toHaveBeenCalled());
  });

  it.each(calls)("%s refuses a signed-out request", async (_name, call) => {
    const id = add();
    signedIn.mockResolvedValue(null);
    expect(await call(id)).toEqual({ success: false, code: "UNAUTHORIZED", error: "Unauthorized" });
    expect(mockDb.read(id).turns).toEqual(open);
  });

  it.each(calls)("%s never returns the text of an exception", async (_name, call) => {
    signedIn.mockRejectedValue(new Error("GEMINI_API_KEY at mongodb://host"));
    const res = (await call(add())) as { success: boolean; error: string };
    expect(res.success).toBe(false);
    expect(Object.values({ ...MESSAGES, scoring: scoringFailed() })).toContain(res.error);
  });
});
