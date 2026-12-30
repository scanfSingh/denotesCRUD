/** @jest-environment node */
import { fakeSessions } from "@/lib/interview/__testutils__/fakeSessions";

const mockDb = fakeSessions();
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));
jest.mock("@/lib/ai/budget", () => ({
  ...jest.requireActual("@/lib/ai/budget"),
  getConfirmedProviders: jest.fn(async () => ({ ok: true, providers: ["gemini"] })),
}));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn(), generateFinalReport: jest.fn() }));
jest.mock("@/lib/interview/answerScoreStore", () => ({
  saveAnswerScores: jest.fn(),
  getAnswerScoresForSession: async () => [],
}));
jest.mock("@/lib/jobReady/feedbackStore", () => ({ appendInterviewFeedback: jest.fn() }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { interview: { progressTracking: true } } }));
jest.mock("@/lib/interview/insightsGenerator", () => ({ generateLearningInsights: jest.fn() }));
jest.mock("@/lib/interview/insightsStore", () => ({ getUserInsights: jest.fn(), saveUserInsights: jest.fn() }));

import { getCurrentUserId as getCurrentUserIdFn } from "../actions";
import { generateFinalReport, generateInterviewTurn as generateFn } from "@/lib/interview/generator";
import * as scoreModule from "@/lib/interview/answerScoreStore";
import { appendInterviewFeedback as appendFn } from "@/lib/jobReady/feedbackStore";
import { getConfirmedProviders } from "@/lib/ai/budget";
import { endInterviewEarly, submitInterviewAnswer } from "../interview-actions";

// The daily AI limit is covered in lib/aiLimits and the *-limit tests; here it never blocks.
jest.mock("@/lib/aiLimits/guard", () => ({
  enforceAiUse: jest.fn().mockResolvedValue({ exempt: true }),
  AiLimitError: class AiLimitError extends Error {},
  aiLimitResponse: jest.fn(),
  aiLimitActionResult: jest.fn(),
}));


const getCurrentUserId = getCurrentUserIdFn as jest.Mock;
const generate = generateFn as jest.Mock;
const finalReport = generateFinalReport as jest.Mock;
const append = appendFn as jest.Mock;
const scores = scoreModule as unknown as Record<string, jest.Mock>;

const USER = "507f1f77bcf86cd799439012";
const feedback = { summary: "ok", strengths: ["a"], improvements: ["b"], score: 8 };
const answerScores = [{ turn: 1, topic: "React", score: 4 }];
const CV_TITLES = ["React", "Node.js"];
const timeUp = { createdAt: new Date("2025-01-01T00:00:00Z") };
const answered = { turns: [{ question: "Q1", answer: "A" }] };
const add = (over: Record<string, unknown> = {}) => mockDb.add(USER, { cvTopicTitles: CV_TITLES, ...over });

beforeEach(() => {
  jest.resetAllMocks();
  mockDb.reset();
  getCurrentUserId.mockResolvedValue(USER);
  (getConfirmedProviders as jest.Mock).mockResolvedValue({ ok: true, providers: ["gemini"] });
  generate.mockResolvedValue({ type: "question", question: "Next?" });
  finalReport.mockResolvedValue({ ok: true, report: { ...feedback, answerScores } });
  scores.saveAnswerScores.mockResolvedValue(undefined);
  append.mockResolvedValue({ updatedTopics: 1 });
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("CV topic titles on the session", () => {
  it("submitInterviewAnswer passes the stored titles to the generator for the next question", async () => {
    await submitInterviewAnswer(add(), "answer");
    expect(generate.mock.calls[0][0].cvTopics).toEqual(CV_TITLES);
    expect(append).not.toHaveBeenCalled();
  });

  it("passes them on the final evaluation too, in both completion paths", async () => {
    await submitInterviewAnswer(add(timeUp), "answer");
    await endInterviewEarly(add(answered));
    expect(finalReport.mock.calls.map((c) => c[0].cvTopics)).toEqual([CV_TITLES, CV_TITLES]);
  });

  it("leaves cvTopics undefined for sessions without titles", async () => {
    await submitInterviewAnswer(add({ cvTopicTitles: undefined }), "answer");
    expect(generate.mock.calls[0][0].cvTopics).toBeUndefined();
  });
});

describe("feedback append after completion", () => {
  it("runs after the scores are saved when the interview finishes", async () => {
    const order: string[] = [];
    scores.saveAnswerScores.mockImplementation(async () => void order.push("save"));
    append.mockImplementation(async () => void order.push("append"));
    const id = add(timeUp);
    expect(await submitInterviewAnswer(id, "answer")).toMatchObject({ success: true, done: true });
    expect(append).toHaveBeenCalledWith(USER, id);
    expect(order).toEqual(["save", "append"]);
  });

  it("runs when ending early, and not when nothing was answered", async () => {
    const id = add(answered);
    await endInterviewEarly(id);
    expect(append).toHaveBeenCalledWith(USER, id);

    append.mockClear();
    await endInterviewEarly(add());
    expect(append).not.toHaveBeenCalled();
  });

  it("never changes the interview result when the append rejects, and logs ids only", async () => {
    const secret = "SECRET-FEEDBACK-TEXT";
    append.mockRejectedValue(new Error("write failed"));
    finalReport.mockResolvedValue({
      ok: true,
      report: { ...feedback, answerScores: [{ turn: 1, topic: "React", score: 4, feedback: secret, tip: secret }] },
    });
    const ids = [add(timeUp), add(answered)];
    expect(await submitInterviewAnswer(ids[0], "my answer")).toEqual({
      success: true, done: true, feedback, detail: expect.objectContaining({ id: ids[0], feedback }),
    });
    expect(await endInterviewEarly(ids[1])).toEqual({
      success: true, feedback, detail: expect.objectContaining({ id: ids[1], feedback }),
    });

    const appendLogs = mockLogError.mock.calls.filter((c) => c[0] === "action/appendInterviewFeedback");
    expect(appendLogs.map((c) => c[2])).toEqual(ids.map((sessionId) => ({ userId: USER, sessionId })));
  });
});
