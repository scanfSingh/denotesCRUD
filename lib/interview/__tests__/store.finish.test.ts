/** @jest-environment node */
import { fakeSessions } from "../__testutils__/fakeSessions";

const mockDb = fakeSessions();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { warn: jest.fn() } }));

import {
  appendNextQuestion,
  claimScoring,
  closeWithoutAnswers,
  createInterviewSession,
  getCompletedSessionScores,
  hasLiveClaim,
  releaseScoring,
  saveAnswer,
  saveRetry,
  storeReport,
} from "../store";

const USER = "507f1f77bcf86cd799439011";
const OTHER = "507f1f77bcf86cd799439012";
const NOW = new Date("2026-05-01T10:00:00Z");
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const report = { summary: "s", strengths: ["a"], improvements: ["b"], score: 7 };
const fb = (score: number) => ({ score, right: ["r"], missing: [], strong: [] });

beforeEach(() => {
  mockDb.reset();
  jest.useFakeTimers({ now: NOW, doNotFake: ["nextTick", "setImmediate", "queueMicrotask"] });
});
afterEach(() => jest.useRealTimers());

describe("saveAnswer", () => {
  const save = (sessionId: string, turnIndex: number, userId = USER) =>
    saveAnswer({ userId, sessionId, turnIndex, answer: "mine" });

  it("saves to the open question and returns the document after the write", async () => {
    const id = mockDb.add(USER);
    expect((await save(id, 0))?.turns[0].answer).toBe("mine");
    expect(mockDb.read(id).turns).toEqual([{ question: "Q1", answer: "mine" }]);
  });

  it("treats a blank stored answer as open", async () => {
    const id = mockDb.add(USER, { turns: [{ question: "Q1", answer: "  " }] });
    expect(await save(id, 0)).not.toBeNull();
  });

  it.each([
    ["the question is already answered", { turns: [{ question: "Q1", answer: "old" }] }, 0],
    ["the index is behind", { turns: [{ question: "Q1" }, { question: "Q2" }] }, 0],
    ["the index is ahead", {}, 1],
    ["the interview is finished", { status: "completed" }, 0],
    ["scoring is running", { scoringClaim: { token: "t", startedAt: ago(119_999) } }, 0],
  ])("changes nothing when %s", async (_name, over, index) => {
    const id = mockDb.add(USER, over);
    const before = mockDb.read(id);
    expect(await save(id, index)).toBeNull();
    expect(mockDb.read(id)).toEqual(before);
  });

  it("changes nothing for another user", async () => {
    const id = mockDb.add(OTHER);
    expect(await save(id, 0)).toBeNull();
    expect(mockDb.read(id).turns[0]).not.toHaveProperty("answer");
  });

  it("removes an expired claim, so a late report cannot miss the new answer", async () => {
    const id = mockDb.add(USER, {
      turns: [{ question: "Q1", answer: "a" }, { question: "Q2" }],
      scoringClaim: { token: "late", startedAt: ago(120_000) },
    });
    expect(await save(id, 1)).not.toBeNull();
    const stored = await storeReport({ userId: USER, sessionId: id, token: "late", feedback: report, completedAt: NOW, excluded: false });
    expect(stored).toBe(false);
    expect(mockDb.read(id).status).toBe("in_progress");
  });
});

describe("appendNextQuestion", () => {
  const answered = { turns: [{ question: "Q1", answer: "a" }] };

  it("adds the question once, with its level", async () => {
    const id = mockDb.add(USER, answered);
    const add = () => appendNextQuestion({ userId: USER, sessionId: id, turnIndex: 0, question: "Q2", level: "hard" });
    expect((await Promise.all([add(), add()])).sort()).toEqual([false, true]);
    expect(mockDb.read(id).turns).toEqual([{ question: "Q1", answer: "a" }, { question: "Q2", level: "hard" }]);
  });

  it("stores the practice feedback with it; the best score only with feedback", async () => {
    const a = mockDb.add(USER, answered);
    const b = mockDb.add(USER, answered);
    await appendNextQuestion({ userId: USER, sessionId: a, turnIndex: 0, question: "Q2", practice: { feedback: fb(6) } });
    await appendNextQuestion({ userId: USER, sessionId: b, turnIndex: 0, question: "Q2", practice: { feedback: null } });
    expect(mockDb.read(a).turns[0]).toEqual({ question: "Q1", answer: "a", feedback: fb(6), attempts: 1, bestScore: 6 });
    expect(mockDb.read(b).turns[0]).toEqual({ question: "Q1", answer: "a", feedback: null, attempts: 1 });
  });

  it("adds nothing to a finished interview or after an open question", async () => {
    const done = mockDb.add(USER, { ...answered, status: "completed" });
    const open = mockDb.add(USER);
    for (const sessionId of [done, open]) {
      expect(await appendNextQuestion({ userId: USER, sessionId, turnIndex: 0, question: "Q2" })).toBe(false);
      expect(mockDb.read(sessionId).turns).toHaveLength(1);
    }
  });
});

describe("saveRetry", () => {
  const turns = [{ question: "Q1", answer: "a", attempts: 1, bestScore: 5 }, { question: "Q2" }];
  const retry = (sessionId: string, previousAttempts: number | undefined = 1) =>
    saveRetry({ userId: USER, sessionId, turnIndex: 0, previousAttempts, feedback: fb(8), best: { score: 8, answer: "b" } });

  it("replaces the answer of its own question; one of two simultaneous retries wins", async () => {
    const id = mockDb.add(USER, { turns });
    expect((await Promise.all([retry(id), retry(id)])).sort()).toEqual([false, true]);
    expect(mockDb.read(id).turns).toEqual([
      { question: "Q1", answer: "b", attempts: 2, bestScore: 8, feedback: fb(8) },
      { question: "Q2" },
    ]);
  });

  it("keeps the answer and best score without a better result", async () => {
    const id = mockDb.add(USER, { turns: [{ question: "Q1", answer: "a" }, { question: "Q2" }] });
    const ok = await saveRetry({ userId: USER, sessionId: id, turnIndex: 0, previousAttempts: undefined, feedback: fb(2) });
    expect(ok).toBe(true);
    expect(mockDb.read(id).turns[0]).toEqual({ question: "Q1", answer: "a", feedback: fb(2), attempts: 2 });
  });

  it.each([
    ["finished", { turns, status: "completed" }],
    ["being scored", { turns, scoringClaim: { token: "t", startedAt: NOW } }],
    ["past that question", { turns: [turns[0], { question: "Q2", answer: "x" }] }],
  ])("changes nothing when the interview is %s", async (_name, over) => {
    const id = mockDb.add(USER, over);
    const before = mockDb.read(id);
    expect(await retry(id)).toBe(false);
    expect(mockDb.read(id)).toEqual(before);
  });
});

describe("scoring claim", () => {
  const answered = { turns: [{ question: "Q1", answer: "a" }, { question: "Q2" }] };
  const claim = (sessionId: string, token = "new", userId = USER) => claimScoring({ userId, sessionId, token, now: NOW });

  it("gives one of several simultaneous callers the claim and counts one attempt", async () => {
    const id = mockDb.add(USER, answered);
    const won = (await Promise.all(["a", "b", "c"].map((t) => claim(id, t)))).filter(Boolean);
    expect(won).toHaveLength(1);
    expect(won[0]?.scoringAttempts).toBe(1);
    expect(mockDb.read(id).scoringAttempts).toBe(1);
  });

  it("can be replaced after 2 minutes and not just before", async () => {
    const live = mockDb.add(USER, { ...answered, scoringClaim: { token: "old", startedAt: ago(119_999) } });
    const expired = mockDb.add(USER, { ...answered, scoringClaim: { token: "old", startedAt: ago(120_000) } });
    expect(await claim(live)).toBeNull();
    expect((await claim(expired))?.scoringClaim?.token).toBe("new");
    expect(hasLiveClaim(mockDb.read(live), NOW)).toBe(true);
    expect(hasLiveClaim({ scoringClaim: { token: "old", startedAt: ago(120_000) } }, NOW)).toBe(false);
    expect(hasLiveClaim({}, NOW)).toBe(false);
  });

  it("is refused without answers, when finished, and for another user", async () => {
    expect(await claim(mockDb.add(USER, { turns: [{ question: "Q1", answer: " " }] }))).toBeNull();
    expect(await claim(mockDb.add(USER, { ...answered, status: "completed" }))).toBeNull();
    expect(await claim(mockDb.add(OTHER, answered))).toBeNull();
  });

  it("is released only by its owner, giving the attempt back only on refund", async () => {
    const id = mockDb.add(USER, answered);
    await claim(id);
    await releaseScoring({ userId: USER, sessionId: id, token: "other", refund: true });
    expect(mockDb.read(id)).toMatchObject({ scoringAttempts: 1, scoringClaim: { token: "new" } });
    await releaseScoring({ userId: USER, sessionId: id, token: "new", refund: false });
    expect(mockDb.read(id).scoringAttempts).toBe(1);
    expect(mockDb.read(id)).not.toHaveProperty("scoringClaim");
    await claim(id);
    await releaseScoring({ userId: USER, sessionId: id, token: "new", refund: true });
    expect(mockDb.read(id).scoringAttempts).toBe(1);
  });

  it("does not throw when the release fails", async () => {
    const id = mockDb.add(USER, answered);
    mockDb.failNext("updateOne");
    await expect(releaseScoring({ userId: USER, sessionId: id, token: "x", refund: false })).resolves.toBeUndefined();
  });
});

describe("storeReport", () => {
  const store = (sessionId: string, token: string, score = 7, excluded = false) =>
    storeReport({ userId: USER, sessionId, token, feedback: { ...report, score }, completedAt: NOW, excluded });

  it("stores the first result and never overwrites it", async () => {
    const id = mockDb.add(USER, { turns: [{ question: "Q1", answer: "a" }] });
    await claimScoring({ userId: USER, sessionId: id, token: "t", now: NOW });
    expect(await store(id, "wrong", 2)).toBe(false);
    expect(await store(id, "t")).toBe(true);
    expect(await store(id, "t", 3)).toBe(false);
    const doc = mockDb.read(id);
    expect(doc).toMatchObject({ status: "completed", feedback: report, completedAt: NOW });
    expect(doc).not.toHaveProperty("scoringClaim");
    expect(doc).not.toHaveProperty("excludedFromVerdict");
  });

  it("stores the exclusion, and the score list carries it only when set", async () => {
    const claimed = { turns: [{ question: "Q1", answer: "a" }], scoringClaim: { token: "t", startedAt: NOW } };
    const id = mockDb.add(USER, claimed);
    await store(id, "t", 7, true);
    expect(mockDb.read(id).excludedFromVerdict).toBe(true);
    await store(mockDb.add(USER, claimed), "t");
    const scores = await getCompletedSessionScores(USER);
    expect(scores.map((s) => s.excludedFromVerdict).sort()).toEqual([true, undefined]);
    expect(scores.filter((s) => "excludedFromVerdict" in s)).toHaveLength(1);
  });
});

describe("closeWithoutAnswers", () => {
  it("closes without feedback", async () => {
    const id = mockDb.add(USER, { turns: [{ question: "Q1", answer: " " }] });
    expect(await closeWithoutAnswers({ userId: USER, sessionId: id })).toBe(true);
    const doc = mockDb.read(id);
    expect(doc).toMatchObject({ status: "completed", endedWithoutAnswers: true, completedAt: NOW });
    expect(doc).not.toHaveProperty("feedback");
  });

  it("does not close when an answer was saved, or for another user", async () => {
    const answered = mockDb.add(USER, { turns: [{ question: "Q1", answer: "a" }] });
    const foreign = mockDb.add(OTHER);
    for (const sessionId of [answered, foreign]) {
      expect(await closeWithoutAnswers({ userId: USER, sessionId })).toBe(false);
      expect(mockDb.read(sessionId).status).toBe("in_progress");
    }
  });
});

it("new sessions carry the start marker", async () => {
  const doc = await createInterviewSession({
    userId: USER,
    resumeText: "r",
    resumeFileName: "f",
    skills: [],
    role: "Dev",
    difficulty: "easy",
    durationMinutes: 30,
    firstQuestion: "Q1",
  });
  expect(mockDb.read(doc._id.toString()).schemaVersion).toBe(1);
});
