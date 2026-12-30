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
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { interview: { roundsPractice: true } } }));
jest.mock("@/lib/featureFlagOverrides", () => ({
  getFeatureFlags: async () => ({ interview: { roundsPractice: true, finishRecovery: true } }),
}));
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
import { getConfirmedProviders } from "@/lib/ai/budget";
import { enforceAiUse } from "@/lib/aiLimits/guard";
import { generateAnswerFeedback, generateFinalReport, generateInterviewTurn } from "@/lib/interview/generator";
import { MAX_ANSWER_CHARS, answerTooLong } from "@/lib/interview/messages";
import { continueInterview, retryInterviewAnswer, submitInterviewAnswer } from "../interview-actions";

const enforce = enforceAiUse as jest.Mock;
const ask = generateInterviewTurn as jest.Mock;
const score = generateAnswerFeedback as jest.Mock;
const report = generateFinalReport as jest.Mock;
const confirmed = getConfirmedProviders as jest.Mock;

const USER = "507f1f77bcf86cd799439011";
const fits = "a".repeat(MAX_ANSWER_CHARS);
const tooLong = `${fits}a`;
const savedLong = "s".repeat(12_000);
const refusal = (n: number) => ({ success: false, code: "ANSWER_TOO_LONG", error: answerTooLong(n) });
const feedback = { summary: "ok", strengths: ["a"], improvements: ["b"], score: 8 };
const practice = {
  mode: "practice",
  turns: [{ question: "Q1", answer: "A1", attempts: 1, bestScore: 3 }, { question: "Q2" }],
};

/** Runs `call` and checks that it stored, counted and asked nothing. */
async function changesNothing<T>(id: string, call: () => Promise<T>): Promise<T> {
  const before = mockDb.read(id);
  const result = await call();
  expect(mockDb.read(id)).toEqual(before);
  [enforce, ask, score, report, confirmed].forEach((m) => expect(m).not.toHaveBeenCalled());
  return result;
}

beforeEach(() => {
  jest.resetAllMocks();
  mockDb.reset();
  (getCurrentUserId as jest.Mock).mockResolvedValue(USER);
  enforce.mockResolvedValue({ exempt: true });
  confirmed.mockResolvedValue({ ok: true, providers: ["gemini"] });
  ask.mockResolvedValue({ type: "question", question: "Q-next" });
  score.mockResolvedValue({ feedback: { score: 7, good: "g", missing: "m", modelAnswer: "x" } });
  report.mockResolvedValue({ ok: true, report: feedback });
});

describe("submitInterviewAnswer length limit", () => {
  it("accepts 10,000 characters and does not count the spaces around them", async () => {
    const id = mockDb.add(USER);
    expect(await submitInterviewAnswer(id, { text: `  ${fits}\n `, turnIndex: 0 })).toMatchObject({
      success: true,
      question: "Q-next",
    });
    expect(mockDb.read(id).turns[0].answer).toBe(fits);
  });

  it.each([
    ["an answer that names its question", { text: ` ${tooLong} `, turnIndex: 0 }],
    ["a plain text answer", tooLong],
  ])("refuses 10,001 characters in %s and changes nothing", async (_name, answer) => {
    const id = mockDb.add(USER);
    expect(await changesNothing(id, () => submitInterviewAnswer(id, answer))).toEqual(refusal(10_001));
  });

  it("refuses a different long text for a question with a saved long answer", async () => {
    const id = mockDb.add(USER, { turns: [{ question: "Q1", answer: savedLong }] });
    const other = `${savedLong}!`;
    expect(await changesNothing(id, () => submitInterviewAnswer(id, { text: other, turnIndex: 0 }))).toEqual(
      refusal(12_001)
    );
  });

  it("answers as before when the interview does not exist", async () => {
    const id = mockDb.add("507f1f77bcf86cd799439012");
    expect(await submitInterviewAnswer(id, { text: tooLong, turnIndex: 0 })).toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("a longer answer that is already saved", () => {
  const resend = { text: savedLong, turnIndex: 0 };

  it("opens again and gets its next question", async () => {
    const id = mockDb.add(USER, { turns: [{ question: "Q1", answer: savedLong }] });
    expect(await continueInterview(id)).toMatchObject({ success: true, turns: [{ answer: savedLong }] });
    expect(await submitInterviewAnswer(id, resend)).toMatchObject({ success: true, question: "Q-next" });
    expect(mockDb.read(id).turns).toMatchObject([{ answer: savedLong }, { question: "Q-next" }]);
  });

  it("returns the next question when that is already stored", async () => {
    const id = mockDb.add(USER, { turns: [{ question: "Q1", answer: savedLong }, { question: "Q2" }] });
    expect(await submitInterviewAnswer(id, resend)).toMatchObject({ success: true, question: "Q2" });
    expect(ask).not.toHaveBeenCalled();
  });

  it("finishes with a report when the time is up", async () => {
    const id = mockDb.add(USER, {
      createdAt: new Date(Date.now() - 31 * 60_000),
      turns: [{ question: "Q1", answer: savedLong }],
    });
    expect(await submitInterviewAnswer(id, resend)).toMatchObject({ success: true, done: true });
    expect(mockDb.read(id).status).toBe("completed");
  });
});

describe("retryInterviewAnswer length limit", () => {
  it("accepts 10,000 characters", async () => {
    const id = mockDb.add(USER, practice);
    expect(await retryInterviewAnswer(id, { text: ` ${fits} `, turnIndex: 0 })).toMatchObject({ success: true });
    expect(mockDb.read(id).turns[0].answer).toBe(fits);
  });

  it("refuses 10,001 characters and changes nothing", async () => {
    const id = mockDb.add(USER, practice);
    expect(await changesNothing(id, () => retryInterviewAnswer(id, { text: tooLong, turnIndex: 0 }))).toEqual(
      refusal(10_001)
    );
  });
});
