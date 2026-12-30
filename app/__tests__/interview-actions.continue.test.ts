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
const mockFlags = { interview: { roundsPractice: true, finishRecovery: true } };
const mockGetFlags = jest.fn(async () => mockFlags);
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { interview: { roundsPractice: true } } }));
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockGetFlags() }));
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
import { AI_DEADLINE_MS, QUESTION_LEASE_MS } from "@/lib/interview/finishConfig";
import { generateAnswerFeedback, generateFinalReport, generateInterviewTurn } from "@/lib/interview/generator";
import { MESSAGES, noMoreQuestions, questionFailed, timeUpForInterview } from "@/lib/interview/messages";
import { logError } from "@/lib/logger";
import {
  continueInterview,
  endInterviewEarly,
  getMyInterviewSessions,
  submitInterviewAnswer,
} from "../interview-actions";

const signedIn = getCurrentUserId as jest.Mock;
const enforce = enforceAiUse as jest.Mock;
const confirmed = getConfirmedProviders as jest.Mock;
const ask = generateInterviewTurn as jest.Mock;
const report = generateFinalReport as jest.Mock;
const paid = [enforce, confirmed, ask, report, generateAnswerFeedback as jest.Mock];

const USER = "507f1f77bcf86cd799439011";
const OTHER = "507f1f77bcf86cd799439012";
const NOW = new Date("2026-05-01T10:00:00Z");
const MIN = 60_000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const feedback = { summary: "ok", strengths: ["a"], improvements: ["b"], score: 8 };
const Q1 = { question: "Q1", answer: "A1" };
const Q2 = { question: "Q2", answer: "A2" };
const resend = { text: "A2", turnIndex: 1 };
const liveClaim = () => ({ scoringClaim: { token: "t", startedAt: new Date() } });
const atMaximum = (last: object) => [
  ...Array.from({ length: interviewConfig.maxTurns - 1 }, (_, i) => ({ question: `Q${i}`, answer: "a" })),
  { question: "last", ...last },
];
const pending = {
  success: false, code: "QUESTION_FAILED", error: MESSAGES.questionPending, stage: "question", answerSaved: true, answeredCount: 2,
};

/** An interview whose last answer is saved and whose next question is missing. */
const missing = (over: Record<string, unknown> = {}) => mockDb.add(USER, { turns: [Q1, Q2], ...over });
const noAi = () => paid.forEach((m) => expect(m).not.toHaveBeenCalled());

/** The next AI question arrives when `resolve` is called. */
function hold() {
  let resolve!: (question: string) => void;
  ask.mockImplementationOnce(
    () => new Promise((done) => { resolve = (question) => done({ type: "question", question }); })
  );
  return { resolve: (question: string) => resolve(question) };
}
async function until(done: () => boolean) {
  for (let i = 0; i < 200 && !done(); i += 1) await Promise.resolve();
  expect(done()).toBe(true);
}

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
  mockDb.reset();
  mockFlags.interview = { roundsPractice: true, finishRecovery: true };
  [signedIn, logError as jest.Mock, ...paid].forEach((m) => m.mockReset());
  mockGetFlags.mockClear();
  signedIn.mockResolvedValue(USER);
  enforce.mockResolvedValue({ exempt: true });
  confirmed.mockResolvedValue({ ok: true, providers: ["gemini"] });
  ask.mockResolvedValue({ type: "question", question: "Q3" });
  report.mockResolvedValue({ ok: true, report: feedback });
});
afterEach(() => jest.useRealTimers());

describe("continueInterview", () => {
  it("returns the saved turns and the time left, and nothing else", async () => {
    const id = mockDb.add(USER, {
      createdAt: ago(6 * MIN),
      turns: [
        { ...Q1, level: "hard", feedback: { score: 3 }, attempts: 1, bestScore: 3 },
        { question: "Q2", answer: "  ", level: "easy" },
      ],
    });
    const before = mockDb.read(id);
    expect(await continueInterview(id)).toStrictEqual({
      success: true,
      turns: [Q1, { question: "Q2" }],
      remainingMs: 24 * MIN,
    });
    expect(mockDb.read(id)).toEqual(before);
  });

  it("works at the daily limit and monthly cap, with the flag off, and reads no flag", async () => {
    enforce.mockRejectedValue(new AiLimitError("interview", 60, new Date()));
    confirmed.mockResolvedValue({ ok: false, reason: "over-cap" });
    mockFlags.interview = { roundsPractice: false, finishRecovery: false };
    expect(await continueInterview(missing())).toMatchObject({ success: true, turns: [Q1, Q2] });
    expect(mockGetFlags).not.toHaveBeenCalled();
    noAi();
  });

  it("opens an interview from before this release, one without answers, and one whose question is being fetched", async () => {
    const old = mockDb.add(USER, { turns: [Q1, { question: "Q2" }], schemaVersion: undefined });
    const empty = mockDb.add(USER);
    const fetching = missing({ questionClaim: { token: "q", startedAt: NOW } });
    for (const id of [old, empty, fetching]) expect(await continueInterview(id)).toMatchObject({ success: true });
    expect((await getMyInterviewSessions()).map((s) => s.canContinue)).toEqual([true, true, true]);
  });

  it.each([
    ["finished", { status: "completed", feedback }, "ALREADY_FINISHED", MESSAGES.alreadyFinishedClose, undefined],
    ["closed without answers", { status: "completed", endedWithoutAnswers: true, turns: [{ question: "Q1" }] }, "ALREADY_FINISHED", MESSAGES.closed, 0],
    ["practice", { mode: "practice", createdAt: ago(31 * MIN) }, "NOT_CONTINUABLE", MESSAGES.practiceNotContinued, 2],
    ["being scored", { scoringClaim: { token: "t", startedAt: ago(119_999) }, createdAt: ago(31 * MIN) }, "SCORING_IN_PROGRESS", MESSAGES.scoringInProgress, 2],
    ["out of time", { createdAt: ago(30 * MIN) }, "TIME_UP", timeUpForInterview(2), 2],
    ["out of time without answers", { createdAt: ago(30 * MIN), turns: [{ question: "Q1" }] }, "TIME_UP", timeUpForInterview(0), 0],
    ["out of questions", { turns: atMaximum({ answer: "a" }) }, "NOT_CONTINUABLE", noMoreQuestions(interviewConfig.maxTurns), interviewConfig.maxTurns],
  ])("does not open an interview that is %s", async (_name, over, code, error, answeredCount) => {
    mockFlags.interview.roundsPractice = false;
    const id = missing(over);
    const before = mockDb.read(id);
    expect(await continueInterview(id)).toStrictEqual({
      success: false, code, error, ...(answeredCount !== undefined ? { answeredCount } : {}),
    });
    expect(mockDb.read(id)).toEqual(before);
    noAi();
  });

  it("opens at the maximum while the last question is open", async () => {
    expect(await continueInterview(mockDb.add(USER, { turns: atMaximum({}) }))).toMatchObject({ success: true });
  });

  it("opens again once a scoring claim has expired", async () => {
    const id = missing({ scoringClaim: { token: "t", startedAt: ago(120_000) } });
    expect(await continueInterview(id)).toMatchObject({ success: true });
  });

  it("reports a failed read without technical text, and logs ids only", async () => {
    const id = missing();
    mockDb.failNext("findOne", new Error("mongodb://host failed"));
    expect(await continueInterview(id)).toStrictEqual({ success: false, code: "OPEN_FAILED", error: MESSAGES.openFailed });
    expect(logError).toHaveBeenCalledWith("action/continueInterview", expect.any(Error), { userId: USER });
  });

  it("answers another user's interview exactly like an unknown one", async () => {
    const foreign = mockDb.add(OTHER, { turns: [Q1] });
    const reply = { success: false, code: "NOT_FOUND", error: "Interview not found" };
    expect(await continueInterview(foreign)).toStrictEqual(reply);
    expect(await continueInterview("507f1f77bcf86cd799439099")).toStrictEqual(reply);
    noAi();
  });

  it("shows what is saved now, and an answer from an older page overwrites nothing", async () => {
    const id = mockDb.add(USER, { turns: [Q1, { question: "Q2" }] });
    await submitInterviewAnswer(id, resend);
    expect(await continueInterview(id)).toMatchObject({ turns: [Q1, Q2, { question: "Q3" }] });
    expect(await submitInterviewAnswer(id, { text: "other", turnIndex: 1 })).toMatchObject({
      code: "MOVED_ON", error: MESSAGES.movedOn,
    });
    expect(mockDb.read(id).turns[1]).toEqual(Q2);
  });
});

describe("the list", () => {
  it.each([
    ["with an open question", { turns: [{ question: "Q1" }] }, true],
    ["with a missing question", {}, true],
    ["at the maximum with the last question open", { turns: atMaximum({}) }, true],
    ["at the maximum with the last question answered", { turns: atMaximum({ answer: "a" }) }, false],
    ["in practice mode", { mode: "practice" }, false],
    ["finished", { status: "completed", feedback }, false],
  ])("says whether an interview %s can be continued", async (_name, over, canContinue) => {
    mockFlags.interview.roundsPractice = false;
    missing({ createdAt: ago(10 * MIN), ...over });
    expect(await getMyInterviewSessions()).toMatchObject([
      { canContinue, remainingMs: "status" in over ? 0 : 20 * MIN },
    ]);
  });

  it("has no time left once the duration is over", async () => {
    missing({ createdAt: ago(31 * MIN) });
    expect(await getMyInterviewSessions()).toMatchObject([{ canContinue: true, remainingMs: 0 }]);
  });
});

describe("a missing next question", () => {
  it("is claimed before the limit is counted, and stopped 45 seconds after the claim", async () => {
    const id = missing({ resumeText: "", resumeFileName: "" });
    enforce.mockImplementation(async () => {
      expect(mockDb.read(id).questionClaim.startedAt).toEqual(NOW);
      jest.setSystemTime(NOW.getTime() + 5_000);
      return { exempt: true };
    });
    expect(await submitInterviewAnswer(id, resend)).toEqual({ success: true, done: false, question: "Q3" });
    expect(ask.mock.calls[0][2]).toEqual({ deadlineAt: NOW.getTime() + AI_DEADLINE_MS });
    expect(mockDb.read(id).turns).toEqual([Q1, Q2, { question: "Q3" }]);
    expect(mockDb.read(id)).not.toHaveProperty("questionClaim");
  });

  it("is fetched once for five simultaneous requests; the others can try again without an AI call", async () => {
    const id = missing();
    const first = hold();
    const all = Array.from({ length: 5 }, () => submitInterviewAnswer(id, resend));
    const losers: unknown[] = [];
    all.forEach((p) => void p.then((r) => losers.push(r)));
    await until(() => losers.length === 4);
    losers.forEach((r) => expect(r).toStrictEqual(pending));
    first.resolve("Q3");
    const results = await Promise.all(all);
    expect(results.filter((r) => r.success)).toEqual([{ success: true, done: false, question: "Q3" }]);
    expect(await submitInterviewAnswer(id, resend)).toStrictEqual({ success: true, done: false, question: "Q3" });
    expect(ask).toHaveBeenCalledTimes(1);
    expect(enforce).toHaveBeenCalledTimes(1);
    expect(mockDb.read(id).turns).toHaveLength(3);
  });

  it.each([
    ["the daily limit", () => enforce.mockRejectedValueOnce(new AiLimitError("interview", 60, new Date())), "AI_LIMIT_REACHED"],
    ["the monthly cap", () => enforce.mockRejectedValueOnce(new AiBudgetError(NOW)), "AI_BUDGET_REACHED"],
    ["an AI failure", () => ask.mockRejectedValueOnce(new Error("x")), "QUESTION_FAILED"],
    ["a report in place of a question", () => ask.mockResolvedValueOnce({ type: "feedback", ...feedback }), "QUESTION_FAILED"],
    ["a failed write", () => ask.mockImplementationOnce(async () => {
      mockDb.failNext("updateOne");
      return { type: "question", question: "Q3" };
    }), "QUESTION_FAILED"],
  ])("can be asked for again at once after %s, counting each fetch", async (_name, arrange, code) => {
    const id = missing();
    arrange();
    expect(await submitInterviewAnswer(id, resend)).toMatchObject({ success: false, code, answerSaved: true });
    expect(mockDb.read(id)).not.toHaveProperty("questionClaim");
    expect(await submitInterviewAnswer(id, resend)).toMatchObject({ success: true, question: "Q3" });
    expect(enforce).toHaveBeenCalledTimes(2);
  });

  it("keeps the answer when the claim itself fails", async () => {
    const id = missing();
    // The flags are read between the refused save and the claim.
    mockGetFlags.mockImplementationOnce(async () => {
      mockDb.failNext("findOneAndUpdate");
      return mockFlags;
    });
    expect(await submitInterviewAnswer(id, resend)).toMatchObject({
      code: "QUESTION_FAILED", error: questionFailed(), answerSaved: true, answeredCount: 2,
    });
    noAi();
  });

  /** Changes the session between the read of the refused answer and the claim. */
  const beforeClaim = (id: string, set: Record<string, unknown>) =>
    mockGetFlags.mockImplementationOnce(async () => {
      mockDb.patch(id, set);
      return mockFlags;
    });

  it("is returned without an AI call when it was stored just before the claim", async () => {
    const id = missing();
    beforeClaim(id, { turns: [Q1, Q2, { question: "stored" }] });
    expect(await submitInterviewAnswer(id, resend)).toStrictEqual({ success: true, done: false, question: "stored" });
    noAi();
  });

  it("is not fetched when scoring starts or ends just before the claim", async () => {
    const scoring = missing();
    beforeClaim(scoring, liveClaim());
    expect(await submitInterviewAnswer(scoring, resend)).toStrictEqual({
      success: false, code: "SCORING_IN_PROGRESS", error: MESSAGES.scoringInProgress, stage: "scoring", answerSaved: true, answeredCount: 2,
    });
    const finished = missing();
    beforeClaim(finished, { status: "completed", feedback });
    expect(await submitInterviewAnswer(finished, resend)).toStrictEqual({
      success: true, done: true, feedback, detail: expect.objectContaining({ id: finished, feedback }),
    });
    noAi();
  });

  it("can be fetched again after 2 minutes; the late first question changes nothing", async () => {
    const id = missing();
    const late = hold();
    const first = submitInterviewAnswer(id, resend);
    await until(() => ask.mock.calls.length === 1);

    jest.setSystemTime(NOW.getTime() + QUESTION_LEASE_MS - 1);
    expect(await submitInterviewAnswer(id, resend)).toStrictEqual(pending);
    jest.setSystemTime(NOW.getTime() + QUESTION_LEASE_MS);
    const current = hold();
    const second = submitInterviewAnswer(id, resend);
    await until(() => ask.mock.calls.length === 2);

    const claimed = mockDb.read(id);
    late.resolve("late");
    expect(await first).toStrictEqual(pending);
    expect(mockDb.read(id)).toEqual(claimed);
    current.resolve("Q3");
    expect(await second).toMatchObject({ success: true, question: "Q3" });
    expect(mockDb.read(id).turns).toEqual([Q1, Q2, { question: "Q3" }]);
  });

  it("is stored when it arrives late and nobody asked again", async () => {
    const id = missing();
    const late = hold();
    const first = submitInterviewAnswer(id, resend);
    await until(() => ask.mock.calls.length === 1);
    jest.setSystemTime(NOW.getTime() + 5 * MIN);
    late.resolve("late");
    expect(await first).toMatchObject({ success: true, question: "late" });
  });

  it("does not hold up the end of the interview", async () => {
    const id = missing({ questionClaim: { token: "q", startedAt: NOW }, createdAt: ago(30 * MIN) });
    expect(await submitInterviewAnswer(id, resend)).toMatchObject({ success: true, done: true });
    const other = missing({ questionClaim: { token: "q", startedAt: NOW } });
    expect(await endInterviewEarly(other)).toMatchObject({ success: true, feedback });
    expect(mockDb.read(other)).not.toHaveProperty("questionClaim");
    expect(ask).not.toHaveBeenCalled();
  });
});

describe("trying again after the interview moved further", () => {
  it("returns everything saved, without levels or scores", async () => {
    const id = missing({
      turns: [Q1, { ...Q2, level: "hard" }, { question: "Q3", answer: "A3", bestScore: 4 }, { question: "Q4" }],
    });
    expect(await submitInterviewAnswer(id, resend)).toStrictEqual({
      success: true,
      done: false,
      question: "Q3",
      turns: [Q1, Q2, { question: "Q3", answer: "A3" }, { question: "Q4" }],
    });
    noAi();
  });

  it("takes the next level from the last question in adaptive practice", async () => {
    const id = missing({
      mode: "practice",
      adaptive: true,
      turns: [
        { ...Q1, level: "easy" },
        { question: "Q2", answer: "A2", level: "medium" },
        { question: "Q3", level: "hard" },
      ],
    });
    expect(await submitInterviewAnswer(id, { text: "A1", turnIndex: 0 })).toMatchObject({
      question: "Q2", level: "easy", levelTrend: "harder", nextLevel: "hard", turns: [{}, {}, { question: "Q3" }],
    });
  });
});
