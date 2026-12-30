/** @jest-environment node */
import { fakeSessions } from "@/lib/interview/__testutils__/fakeSessions";

const mockDb = fakeSessions();
type Row = { userId: string; sessionId: string; turnIndex: number; question: string; answer: string; score: number; tip?: string };
let mockRows: Row[] = [];
const mockRead = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn(), isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/logger", () => ({
  logError: jest.fn(),
  logWarn: jest.fn(),
  logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
}));
const mockFlags = { interview: { progressTracking: true, roundsPractice: true, finishRecovery: true } };
jest.mock("@/lib/featureFlags", () => ({ featureFlags: { interview: { progressTracking: true, roundsPractice: true } } }));
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: async () => mockFlags }));
jest.mock("@/lib/interview/generator", () => ({
  generateInterviewTurn: jest.fn(),
  generateAnswerFeedback: jest.fn(),
  generateFinalReport: jest.fn(),
}));
jest.mock("@/lib/interview/answerScoreStore", () => ({
  saveAnswerScores: async (userId: string, sessionId: string, scores: Omit<Row, "userId" | "sessionId">[]) => {
    mockRows.push(...scores.map((s) => ({ ...s, userId, sessionId })));
  },
  getAnswerScoresForSession: (userId: string, sessionId: string) => mockRead(userId, sessionId),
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
import { logError } from "@/lib/logger";
import {
  continueInterview,
  endInterviewEarly,
  finishPastInterview,
  getMyInterviewDetail,
  submitInterviewAnswer,
} from "../interview-actions";

const signedIn = getCurrentUserId as jest.Mock;
const paid = [enforceAiUse, getConfirmedProviders, generateInterviewTurn, generateAnswerFeedback, generateFinalReport] as jest.Mock[];
const [enforce, confirmed, ask, , report] = paid;

const USER = "507f1f77bcf86cd799439011";
const OTHER = "507f1f77bcf86cd799439012";
const feedback = { summary: "ok", strengths: ["a"], improvements: ["b"], score: 8 };
const answerScores = [
  { turn: 1, topic: "Node", score: 4, tip: "Name an example." },
  { turn: 2, topic: "SQL", score: 9 },
];
const open = [{ question: "Q1", answer: "A1" }, { question: "Q2" }];
const both = [open[0], { question: "Q2", answer: "A2" }];
const first = { ...both[0], score: 4, tip: "Name an example." };
const second = { ...both[1], score: 9 };
const timeUp = { createdAt: new Date("2025-01-01T00:00:00Z") };
const last = { text: "A2", turnIndex: 1 };

const add = (over: Record<string, unknown> = {}) => mockDb.add(USER, { turns: open, ...over });
const detailOf = (result: unknown) => (result as { detail?: unknown }).detail;

beforeEach(() => {
  mockDb.reset();
  mockRows = [];
  mockFlags.interview.progressTracking = true;
  [signedIn, mockRead, logError as jest.Mock, ...paid].forEach((m) => m.mockReset());
  mockRead.mockImplementation(async (userId, sessionId) =>
    mockRows.filter((r) => r.userId === userId && r.sessionId === sessionId)
  );
  signedIn.mockResolvedValue(USER);
  enforce.mockResolvedValue({ exempt: true });
  confirmed.mockResolvedValue({ ok: true, providers: ["gemini"] });
  ask.mockResolvedValue({ type: "question", question: "Q3" });
  report.mockResolvedValue({ ok: true, report: { ...feedback, answerScores } });
});

describe("the report returned on finishing equals the one opened later", () => {
  it.each([
    ["the last answer", timeUp, (id: string) => submitInterviewAnswer(id, last), [first, second]],
    ["End interview", {}, endInterviewEarly, [first, { question: "Q2" }]],
    ["time up in the page", { ...timeUp, turns: both }, endInterviewEarly, [first, second]],
    ["the Report tab button", { turns: both }, finishPastInterview, [first, second]],
    [
      "an interview that was continued",
      {},
      async (id: string) => {
        expect(await continueInterview(id)).toMatchObject({ success: true });
        await submitInterviewAnswer(id, last);
        return endInterviewEarly(id);
      },
      [first, second, { question: "Q3" }],
    ],
  ])("%s", async (_name, over, finish, turns) => {
    const id = add(over);
    const detail = detailOf(await finish(id));
    expect(detail).toMatchObject({ id, feedback, scores: "ready" });
    expect((detail as { turns: unknown }).turns).toEqual(turns);
    expect(await getMyInterviewDetail(id)).toEqual(detail);
    expect(JSON.stringify(detail)).not.toContain("CV-TEXT");
    expect(report).toHaveBeenCalledTimes(1);
  });

  it("also when the last answer is sent again after the finish", async () => {
    const id = add(timeUp);
    const result = await submitInterviewAnswer(id, last);
    expect(await submitInterviewAnswer(id, last)).toEqual(result);
    expect(report).toHaveBeenCalledTimes(1);
  });
});

it("opening a report again makes no AI, limit or budget call and changes nothing", async () => {
  const id = add({ status: "completed", feedback, turns: both });
  mockRows = [{ userId: USER, sessionId: id, turnIndex: 1, question: "Q2", answer: "A2", score: 6 }];
  const before = mockDb.read(id);
  const opened = await getMyInterviewDetail(id);
  expect(opened).toMatchObject({ scores: "ready", turns: [both[0], { ...both[1], score: 6 }] });
  expect(opened?.turns[0]).not.toHaveProperty("score");
  expect(await getMyInterviewDetail(id)).toEqual(opened);
  expect(mockDb.read(id)).toEqual(before);
  expect(mockRows).toHaveLength(1);
  paid.forEach((m) => expect(m).not.toHaveBeenCalled());
});

it("a failed read of the scores leaves every report intact, and only ids are logged", async () => {
  mockRead.mockRejectedValue(new Error("db down"));
  const ids = [add(timeUp), add(), add()];
  const results = [
    detailOf(await submitInterviewAnswer(ids[0], last)),
    detailOf(await endInterviewEarly(ids[1])),
    detailOf(await finishPastInterview(ids[2])),
    await getMyInterviewDetail(ids[2]),
  ];
  results.forEach((d) => expect(d).toMatchObject({ feedback, scores: "unavailable" }));
  expect(JSON.stringify(results)).not.toMatch(/"tip"|"score":4/);
  const logs = (logError as jest.Mock).mock.calls;
  expect(logs.map((c) => c[2])).toEqual([...ids, ids[2]].map((sessionId) => ({ userId: USER, sessionId })));
});

it("with the scores flag off reads no scores and does not mention them; on again shows the stored ones", async () => {
  mockFlags.interview.progressTracking = false;
  const id = add();
  const detail = detailOf(await endInterviewEarly(id));
  expect(detail).toMatchObject({ id, feedback });
  expect(detail).not.toHaveProperty("scores");
  expect(JSON.stringify(detail)).not.toContain("tip");
  expect(mockRead).not.toHaveBeenCalled();
  mockFlags.interview.progressTracking = true;
  expect(await getMyInterviewDetail(id)).toMatchObject({ scores: "ready", turns: [first, { question: "Q2" }] });
});

it("reads scores for the signed-in owner only", async () => {
  const id = mockDb.add(OTHER, { status: "completed", feedback, turns: both });
  mockRows = [{ userId: OTHER, sessionId: id, turnIndex: 0, question: "Q1", answer: "A1", score: 6 }];
  expect(await getMyInterviewDetail(id)).toBeNull();
  for (const call of [endInterviewEarly, finishPastInterview, (s: string) => submitInterviewAnswer(s, last)]) {
    expect(await call(id)).toMatchObject({ success: false, error: "Interview not found" });
  }
  expect(mockRead).not.toHaveBeenCalled();
  signedIn.mockResolvedValue(OTHER);
  await getMyInterviewDetail(id);
  expect(mockRead.mock.calls).toEqual([[OTHER, id]]);
});

it("a real interview that is still open never carries a score, tip or report", async () => {
  const id = add({ turns: [{ ...open[0], bestScore: 3 }, open[1]] });
  mockRows = [{ userId: USER, sessionId: id, turnIndex: 0, question: "Q1", answer: "A1", score: 6, tip: "T" }];
  for (const reply of [await continueInterview(id), await submitInterviewAnswer(id, last), await continueInterview(id)]) {
    expect(reply).toMatchObject({ success: true });
    expect(JSON.stringify(reply)).not.toMatch(/score|tip|detail/i);
  }
  expect(mockRead).not.toHaveBeenCalled();
});
