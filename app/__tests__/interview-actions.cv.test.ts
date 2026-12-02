const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({
  logError: (...a: unknown[]) => mockLogError(...a),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({
  getInterviewSession: jest.fn(),
  appendQuestion: jest.fn(),
  answerLastTurn: jest.fn(),
  completeInterviewSession: jest.fn(),
  completeInterviewWithoutFeedback: jest.fn(),
  listInterviewSessions: jest.fn(),
  isInterviewTimeUp: jest.fn(),
  getCompletedInterviewFeedbacks: jest.fn(),
}));
jest.mock("@/lib/interview/answerScoreStore", () => ({ saveAnswerScores: jest.fn() }));
jest.mock("@/lib/jobReady/feedbackStore", () => ({ appendInterviewFeedback: jest.fn() }));
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { interview: { progressTracking: true } } }));
jest.mock("@/lib/interview/insightsGenerator", () => ({ generateLearningInsights: jest.fn() }));
jest.mock("@/lib/interview/insightsStore", () => ({ getUserInsights: jest.fn(), saveUserInsights: jest.fn() }));

import { getCurrentUserId as getCurrentUserIdFn } from "../actions";
import { generateInterviewTurn as generateFn } from "@/lib/interview/generator";
import * as storeModule from "@/lib/interview/store";
import * as scoreModule from "@/lib/interview/answerScoreStore";
import { appendInterviewFeedback as appendFn } from "@/lib/jobReady/feedbackStore";
import { endInterviewEarly, submitInterviewAnswer } from "../interview-actions";

// The daily AI limit is covered in lib/aiLimits and the *-limit tests; here it never blocks.
jest.mock("@/lib/aiLimits/guard", () => ({
  enforceAiLimit: jest.fn().mockResolvedValue({ exempt: true }),
  AiLimitError: class AiLimitError extends Error {},
  aiLimitResponse: jest.fn(),
  aiLimitActionResult: jest.fn(),
}));


const getCurrentUserId = getCurrentUserIdFn as jest.Mock;
const generate = generateFn as jest.Mock;
const append = appendFn as jest.Mock;
const store = storeModule as unknown as Record<string, jest.Mock>;
const scores = scoreModule as unknown as Record<string, jest.Mock>;

const ID = "507f1f77bcf86cd799439011";
const feedback = { summary: "ok", strengths: ["a"], improvements: ["b"], score: 8 };
const CV_TITLES = ["React", "Node.js"];

function doc(over: Record<string, unknown> = {}) {
  return {
    _id: { toString: () => ID },
    resumeText: "SECRET-CV",
    skills: ["React"],
    role: "Dev",
    difficulty: "easy",
    durationMinutes: 30,
    status: "in_progress",
    turns: [{ question: "Q1" }],
    cvTopicTitles: CV_TITLES,
    createdAt: new Date("2025-01-01T00:00:00Z"),
    updatedAt: new Date("2025-01-01T00:00:00Z"),
    ...over,
  };
}

beforeEach(() => {
  jest.resetAllMocks();
  getCurrentUserId.mockResolvedValue("user1");
  store.answerLastTurn.mockResolvedValue(undefined);
  scores.saveAnswerScores.mockResolvedValue(undefined);
  append.mockResolvedValue({ updatedTopics: 1 });
  jest.spyOn(console, "error").mockImplementation(() => {});
});

describe("CV topic titles on the session", () => {
  it("submitInterviewAnswer passes the stored titles to the generator for the next question", async () => {
    store.getInterviewSession.mockResolvedValue(doc());
    store.isInterviewTimeUp.mockReturnValue(false);
    generate.mockResolvedValue({ type: "question", question: "Next?" });
    await submitInterviewAnswer(ID, "answer");
    expect(generate.mock.calls[0][0].cvTopics).toEqual(CV_TITLES);
    expect(append).not.toHaveBeenCalled();
  });

  it("passes them on the final evaluation too, in both completion paths", async () => {
    store.getInterviewSession.mockResolvedValue(doc());
    store.isInterviewTimeUp.mockReturnValue(true);
    generate.mockResolvedValue({ type: "feedback", ...feedback, answerScores: [{ turn: 1, topic: "React", score: 4 }] });
    await submitInterviewAnswer(ID, "answer");
    expect(generate.mock.calls[0][0].cvTopics).toEqual(CV_TITLES);

    store.getInterviewSession.mockResolvedValue(doc({ turns: [{ question: "Q1", answer: "A" }] }));
    await endInterviewEarly(ID);
    expect(generate.mock.calls[1][0].cvTopics).toEqual(CV_TITLES);
  });

  it("leaves cvTopics undefined for sessions without titles", async () => {
    store.getInterviewSession.mockResolvedValue(doc({ cvTopicTitles: undefined }));
    store.isInterviewTimeUp.mockReturnValue(false);
    generate.mockResolvedValue({ type: "question", question: "Next?" });
    await submitInterviewAnswer(ID, "answer");
    expect(generate.mock.calls[0][0].cvTopics).toBeUndefined();
  });
});

describe("feedback append after completion", () => {
  it("runs after the scores are saved when the interview finishes", async () => {
    store.getInterviewSession.mockResolvedValue(doc());
    store.isInterviewTimeUp.mockReturnValue(true);
    generate.mockResolvedValue({ type: "feedback", ...feedback, answerScores: [{ turn: 1, topic: "React", score: 4 }] });
    const order: string[] = [];
    scores.saveAnswerScores.mockImplementation(async () => void order.push("save"));
    append.mockImplementation(async () => void order.push("append"));
    const res = await submitInterviewAnswer(ID, "answer");
    expect(res).toMatchObject({ success: true, done: true });
    expect(append).toHaveBeenCalledWith("user1", ID);
    expect(order).toEqual(["save", "append"]);
  });

  it("runs when ending early, and not when nothing was answered", async () => {
    store.getInterviewSession.mockResolvedValue(doc({ turns: [{ question: "Q1", answer: "A" }] }));
    generate.mockResolvedValue({ type: "feedback", ...feedback, answerScores: [{ turn: 1, topic: "React", score: 4 }] });
    await endInterviewEarly(ID);
    expect(append).toHaveBeenCalledWith("user1", ID);

    append.mockClear();
    store.getInterviewSession.mockResolvedValue(doc({ turns: [{ question: "Q1" }] }));
    await endInterviewEarly(ID);
    expect(append).not.toHaveBeenCalled();
  });

  it("never changes the interview result when the append rejects, and logs ids only", async () => {
    const secret = "SECRET-FEEDBACK-TEXT";
    append.mockRejectedValue(new Error("write failed"));
    store.getInterviewSession.mockResolvedValue(doc());
    store.isInterviewTimeUp.mockReturnValue(true);
    generate.mockResolvedValue({
      type: "feedback",
      ...feedback,
      answerScores: [{ turn: 1, topic: "React", score: 4, feedback: secret, tip: secret }],
    });
    const submit = await submitInterviewAnswer(ID, "my answer");
    expect(submit).toEqual({ success: true, done: true, feedback });

    store.getInterviewSession.mockResolvedValue(doc({ turns: [{ question: "Q1", answer: "A" }] }));
    const ended = await endInterviewEarly(ID);
    expect(ended).toEqual({ success: true, feedback });

    const appendLogs = mockLogError.mock.calls.filter((c) => c[0] === "action/appendInterviewFeedback");
    expect(appendLogs).toHaveLength(2);
    for (const call of appendLogs) {
      expect(call[2]).toEqual({ userId: "user1", sessionId: ID });
      expect(JSON.stringify(call[2])).not.toContain(secret);
    }
  });
});
