/** @jest-environment node */
const topics = { findOne: jest.fn(), updateOne: jest.fn() };
const reindex = jest.fn();
const mockLogWarn = jest.fn();
const getSession = jest.fn();
const getScores = jest.fn();
const listCv = jest.fn();
const getEnabled = jest.fn();
jest.mock("mongodb", () => ({
  ObjectId: class {
    constructor(public id: string) {}
    toString() {
      return this.id;
    }
  },
}));
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => topics }) }) },
}));
jest.mock("@/lib/rag/ingest", () => ({ scheduleUserContentReindex: (...a: unknown[]) => reindex(...a) }));
jest.mock("@/lib/logger", () => ({
  logWarn: (...a: unknown[]) => mockLogWarn(...a),
  logError: jest.fn(),
}));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    interview: { enabled: true, progressTracking: true },
    jobReady: { cvOnboarding: true, interviewFeedback: true },
    topics: { enabled: true },
  },
}));
jest.mock("@/lib/interview/store", () => ({ getInterviewSession: (...a: unknown[]) => getSession(...a) }));
jest.mock("@/lib/interview/answerScoreStore", () => ({ getAnswerScoresForSession: (...a: unknown[]) => getScores(...a) }));
jest.mock("../cvTopicStore", () => ({ listCvTopicsForMatching: (...a: unknown[]) => listCv(...a) }));
jest.mock("../stateStore", () => ({ getFeedbackAppendEnabled: (...a: unknown[]) => getEnabled(...a) }));

import { featureFlags } from "@/lib/featureFlags";
import { appendInterviewFeedback } from "../feedbackStore";
import { upsertFeedbackBlock, buildFeedbackBlock } from "../feedbackSection";
import { sha256Hex } from "../cvPlanner";

const flags = featureFlags as unknown as {
  interview: { enabled: boolean; progressTracking: boolean };
  jobReady: { cvOnboarding: boolean; interviewFeedback: boolean };
  topics: { enabled: boolean };
};

const UID = "507f1f77bcf86cd799439011";
const SID = "507f1f77bcf86cd799439abc";
const ORIG = "<p>React notes</p>";

const row = (topic: string, score: number, feedback?: string, tip?: string) => ({
  topic,
  topicKey: topic.toLowerCase(),
  score,
  feedback,
  tip,
});

beforeEach(() => {
  jest.resetAllMocks();
  flags.interview.enabled = true;
  flags.interview.progressTracking = true;
  flags.jobReady.cvOnboarding = true;
  flags.jobReady.interviewFeedback = true;
  flags.topics.enabled = true;
  getEnabled.mockResolvedValue(true);
  getSession.mockResolvedValue({ completedAt: new Date("2026-11-28T10:00:00Z") });
  listCv.mockResolvedValue([
    { id: "t1", title: "React", cvKey: "react" },
    { id: "t2", title: "SQL", cvKey: "sql" },
    { id: "t3", title: "Docker", cvKey: "docker" },
  ]);
  getScores.mockResolvedValue([
    row("React", 4, "Missed hooks rules", "Review useEffect"),
    row("SQL", 3, "Weak joins", "Practise joins"),
    row("Kubernetes", 2, "No clue", "Read docs"),
  ]);
  topics.findOne.mockResolvedValue({ description: ORIG });
  topics.updateOne.mockResolvedValue({ matchedCount: 1 });
});

describe("appendInterviewFeedback", () => {
  it("writes only matching CV topics, scoped by user and source, with the previous description as filter", async () => {
    const res = await appendInterviewFeedback(UID, SID);
    expect(res).toEqual({ updatedTopics: 2 });
    expect(topics.updateOne).toHaveBeenCalledTimes(2);
    const [filter, update] = topics.updateOne.mock.calls[0];
    expect(String(filter.userId)).toBe(UID);
    expect(filter.source).toBe("cv");
    expect(String(filter._id)).toBe("t1");
    expect(filter.description).toBe(ORIG);
    expect(update.$set.description.startsWith(ORIG)).toBe(true);
    expect(update.$set.description).toContain("Missed hooks rules");
    expect(update.$set).not.toHaveProperty("cvDescriptionHash");
    const readFilter = topics.findOne.mock.calls[0][0];
    expect(String(readFilter.userId)).toBe(UID);
    expect(readFilter.source).toBe("cv");
    // Docker has no answers; Kubernetes matches no CV topic: neither is written.
    const ids = topics.updateOne.mock.calls.map((c) => String(c[0]._id));
    expect(ids).toEqual(["t1", "t2"]);
    expect(getSession).toHaveBeenCalledWith(SID, UID);
    expect(getScores).toHaveBeenCalledWith(UID, SID);
  });

  it.each([
    ["as generated", { description: ORIG, cvDescriptionHash: sha256Hex(ORIG) }],
    [
      "as last written with feedback",
      { description: `${ORIG}<p>old</p>`, cvDescriptionHash: sha256Hex(ORIG), cvFeedbackHash: sha256Hex(`${ORIG}<p>old</p>`) },
    ],
  ])("stores the new description hash when the topic is %s", async (_name, doc) => {
    topics.findOne.mockResolvedValue(doc);
    await appendInterviewFeedback(UID, SID);
    const { $set } = topics.updateOne.mock.calls[0][1];
    expect($set.cvFeedbackHash).toBe(sha256Hex($set.description));
    expect(topics.findOne.mock.calls[0][1]).toEqual({
      projection: { description: 1, cvDescriptionHash: 1, cvFeedbackHash: 1 },
    });
  });

  it("leaves the hash alone when the user edited the description", async () => {
    topics.findOne.mockResolvedValue({
      description: `${ORIG}<p>mine</p>`,
      cvDescriptionHash: sha256Hex(ORIG),
      cvFeedbackHash: sha256Hex(`${ORIG}<p>old</p>`),
    });
    await appendInterviewFeedback(UID, SID);
    expect(topics.updateOne.mock.calls[0][1].$set).not.toHaveProperty("cvFeedbackHash");
  });

  it("schedules one reindex when two topics changed and none when nothing changed", async () => {
    await appendInterviewFeedback(UID, SID);
    expect(reindex).toHaveBeenCalledTimes(1);
    expect(reindex).toHaveBeenCalledWith(UID);

    reindex.mockClear();
    getScores.mockResolvedValue([row("Kubernetes", 2, "x", "y")]);
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 0 });
    expect(reindex).not.toHaveBeenCalled();
  });

  it("is idempotent for the same session: an up-to-date description is not rewritten", async () => {
    const block = buildFeedbackBlock({
      sessionId: SID,
      date: new Date("2026-11-28T10:00:00Z"),
      answers: [{ score: 4, feedback: "Missed hooks rules", tip: "Review useEffect" }],
    });
    topics.findOne.mockResolvedValueOnce({ description: upsertFeedbackBlock(ORIG, block!) });
    getScores.mockResolvedValue([row("React", 4, "Missed hooks rules", "Review useEffect")]);
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 0 });
    expect(topics.updateOne).not.toHaveBeenCalled();
    expect(reindex).not.toHaveBeenCalled();
  });

  it("skips topics whose answers carry no feedback text (old sessions)", async () => {
    getScores.mockResolvedValue([row("React", 4), row("SQL", 3)]);
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 0 });
    expect(topics.updateOne).not.toHaveBeenCalled();
  });

  it("retries once against the new text when the write loses a race", async () => {
    getScores.mockResolvedValue([row("React", 4, "Missed hooks rules", "Review useEffect")]);
    topics.findOne
      .mockResolvedValueOnce({ description: ORIG })
      .mockResolvedValueOnce({ description: `${ORIG}<p>user typed</p>` });
    topics.updateOne.mockResolvedValueOnce({ matchedCount: 0 }).mockResolvedValueOnce({ matchedCount: 1 });
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 1 });
    expect(topics.findOne).toHaveBeenCalledTimes(2);
    const retry = topics.updateOne.mock.calls[1];
    expect(retry[0].description).toBe(`${ORIG}<p>user typed</p>`);
    expect(retry[1].$set.description).toContain("<p>user typed</p>");
  });

  it("skips without throwing after a second lost race and logs ids only", async () => {
    getScores.mockResolvedValue([row("React", 4, "SECRET-FEEDBACK", "SECRET-TIP")]);
    topics.updateOne.mockResolvedValue({ matchedCount: 0 });
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 0 });
    expect(topics.updateOne).toHaveBeenCalledTimes(2);
    expect(reindex).not.toHaveBeenCalled();
    const logged = JSON.stringify(mockLogWarn.mock.calls);
    expect(logged).not.toContain("SECRET");
    expect(logged).not.toContain("React");
    expect(logged).toContain(SID);
  });

  it("skips when the topic vanished", async () => {
    topics.findOne.mockResolvedValue(null);
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 0 });
    expect(topics.updateOne).not.toHaveBeenCalled();
  });

  it("does nothing when the user opted out", async () => {
    getEnabled.mockResolvedValue(false);
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 0 });
    expect(getSession).not.toHaveBeenCalled();
    expect(topics.updateOne).not.toHaveBeenCalled();
  });

  it.each([
    ["the flag", () => (flags.jobReady.interviewFeedback = false)],
    ["interview.progressTracking", () => (flags.interview.progressTracking = false)],
    ["topics.enabled", () => (flags.topics.enabled = false)],
  ])("does nothing when %s is off", async (_n, off) => {
    off();
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 0 });
    expect(getEnabled).not.toHaveBeenCalled();
    expect(topics.updateOne).not.toHaveBeenCalled();
  });

  it("does nothing for a session the user does not own, or with no answers or no CV topics", async () => {
    getSession.mockResolvedValue(null);
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 0 });
    getSession.mockResolvedValue({});
    getScores.mockResolvedValue([]);
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 0 });
    getScores.mockResolvedValue([row("React", 4, "a", "b")]);
    listCv.mockResolvedValue([]);
    expect(await appendInterviewFeedback(UID, SID)).toEqual({ updatedTopics: 0 });
    expect(topics.updateOne).not.toHaveBeenCalled();
  });

  it("propagates store errors to the caller (the action wrapper swallows them)", async () => {
    getScores.mockRejectedValue(new Error("db down"));
    await expect(appendInterviewFeedback(UID, SID)).rejects.toThrow("db down");
  });
});
