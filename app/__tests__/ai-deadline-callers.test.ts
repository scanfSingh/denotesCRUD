/** @jest-environment node */
jest.mock("../actions", () => ({ getCurrentUserId: jest.fn(), getTopics: jest.fn(), createTopic: jest.fn(), isCurrentUserAdmin: jest.fn() }));
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn(), logWarn: jest.fn(), logger: { info: jest.fn(), warn: jest.fn(), error: jest.fn() } }));
jest.mock("next/cache", () => ({ revalidatePath: jest.fn() }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    interview: { enabled: true, learningPlan: true, progressTracking: true },
    dailyPractice: { enabled: true },
    jobMatch: { enabled: true },
    jobReady: { cvOnboarding: true },
    topics: { enabled: true },
  },
}));
jest.mock("@/lib/featureGate", () => ({ featureGateResponse: async () => null }));
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: async () => ({ interview: { roundsPractice: false } }) }));
jest.mock("@/lib/analytics/events", () => ({ trackEvent: jest.fn() }));
jest.mock("@/lib/interview/config", () => ({
  interviewConfig: { maxResumeBytes: 1024, gemini: { apiKey: "g" }, groq: { apiKey: "" } },
}));
jest.mock("@/lib/interview/generator", () => ({ generateInterviewTurn: jest.fn(), generateFinalReport: jest.fn(), generateAnswerFeedback: jest.fn() }));
jest.mock("@/lib/interview/resumeParser", () => ({ parseResumeFile: jest.fn() }));
jest.mock("@/lib/interview/resumeStore", () => ({ getUserResume: jest.fn(), saveUserResume: jest.fn() }));
jest.mock("@/lib/interview/store", () => ({
  createInterviewSession: jest.fn(),
  getCompletedInterviewFeedbacks: jest.fn(),
  getCompletedSessionScores: jest.fn(),
  getLatestSessionRole: jest.fn(),
}));
jest.mock("@/lib/interview/answerScoreStore", () => ({ getAnswerScoresForUser: jest.fn(), getAnswerScoresForTopic: jest.fn() }));
jest.mock("@/lib/interview/insightsStore", () => ({ getUserInsights: jest.fn(), saveUserInsights: jest.fn() }));
jest.mock("@/lib/interview/insightsGenerator", () => ({ generateLearningInsights: jest.fn() }));
jest.mock("@/lib/interview/revisionTipGenerator", () => ({ generateRevisionTip: jest.fn() }));
jest.mock("@/lib/dailyPractice/scorer", () => ({ scorePracticeAnswer: jest.fn() }));
jest.mock("@/lib/dailyPractice/store", () => ({ getPracticeDay: jest.fn() }));
jest.mock("@/lib/jobReady/llm", () => ({ AiUnavailableError: class AiUnavailableError extends Error {}, generateJsonText: jest.fn() }));
jest.mock("@/lib/jobReady/generation", () => ({ planCv: jest.fn(), runBatch: jest.fn() }));
jest.mock("@/lib/jobReady/stateStore", () => ({ getState: jest.fn(), startUpload: jest.fn(), acquireLock: jest.fn(), releaseLock: jest.fn() }));
jest.mock("@/lib/jobReady/view", () => ({ isAiConfigured: () => true, isJobReadyEnabled: () => true, loadJobReadyView: jest.fn() }));
jest.mock("@/lib/jobReady/cvTopicStore", () => ({ listCvTopicsForMatching: jest.fn() }));
jest.mock("@/lib/jobReady/feedbackStore", () => ({ appendInterviewFeedback: jest.fn() }));
jest.mock("@/lib/jobMatch/store", () => ({ getJobMatch: jest.fn(), saveJobMatch: jest.fn() }));
jest.mock("@/lib/rag/pipeline", () => ({ chat: jest.fn() }));
jest.mock("@/lib/rag/ingest", () => ({ ingestUrls: jest.fn(), ingestUserContent: jest.fn() }));
jest.mock("@/lib/rag/vectorStore", () => ({ resetVectorStore: jest.fn(), vectorStoreStats: jest.fn(), userNamespace: jest.fn() }));
jest.mock("@/lib/aiLimits/guard", () => ({
  ...jest.requireActual("@/lib/aiLimits/guard"),
  enforceAiUse: jest.fn(),
}));

import { NextRequest } from "next/server";
import { CHAT_FAILED, LEARNING_PLAN_FAILED, REVISION_TIP_FAILED } from "@/lib/ai/messages";
import { enforceAiUse } from "@/lib/aiLimits/guard";
import { scorePracticeAnswer } from "@/lib/dailyPractice/scorer";
import { getPracticeDay } from "@/lib/dailyPractice/store";
import { getAnswerScoresForTopic, getAnswerScoresForUser } from "@/lib/interview/answerScoreStore";
import { generateInterviewTurn } from "@/lib/interview/generator";
import { generateLearningInsights } from "@/lib/interview/insightsGenerator";
import { parseResumeFile } from "@/lib/interview/resumeParser";
import { getUserResume } from "@/lib/interview/resumeStore";
import { generateRevisionTip } from "@/lib/interview/revisionTipGenerator";
import { getCompletedInterviewFeedbacks, getCompletedSessionScores } from "@/lib/interview/store";
import { planCv, runBatch } from "@/lib/jobReady/generation";
import { AiUnavailableError, generateJsonText } from "@/lib/jobReady/llm";
import { acquireLock, getState, startUpload } from "@/lib/jobReady/stateStore";
import { ingestUserContent } from "@/lib/rag/ingest";
import { chat } from "@/lib/rag/pipeline";
import { getCurrentUserId } from "../actions";
import { POST as startInterview } from "../api/interview/start/route";
import { POST as generateCv } from "../api/job-ready/cv/generate/route";
import { POST as uploadCv } from "../api/job-ready/cv/route";
import { POST as sendChat } from "../api/rag/chat/route";
import { submitDailyPractice } from "../daily-practice-actions";
import { generateMyLearningInsights } from "../interview-actions";
import { generateMyLearningPlan } from "../interview-learning-plan-actions";
import { getMyRevisionTip } from "../interview-progress-actions";
import { analyzeJobDescription } from "../job-match-actions";
import { syncMyNotesToRag } from "../rag-actions";

const m = (fn: unknown) => fn as jest.Mock;
const START = new Date("2026-05-01T10:00:00Z").getTime();
/** What an exception may say; none of it may reach the user. */
const technical = () => new Error("Could not reach Gemini or Groq. Check GEMINI_API_KEY/GROQ_API_KEY.");

const cvFile = Object.assign(new Blob(["%PDF-1.7"]), { name: "cv.pdf" });
const form = (field: string, file?: unknown) =>
  ({ formData: async () => ({ get: (k: string) => (k === field && file) || (k === "role" && "Dev") || null }) }) as unknown as NextRequest;
const chatRequest = { json: async () => ({ message: "hi", sessionId: "s" }) } as unknown as NextRequest;
const answered = [{ topic: "T", topicKey: "t", question: "Q", answer: "A", score: 2, createdAt: new Date(START) }];

beforeEach(() => {
  jest.useFakeTimers({ now: START });
  jest.resetAllMocks();
  mockAuth.mockResolvedValue({ user: { id: "u1" } });
  m(getCurrentUserId).mockResolvedValue("u1");
  // The usage check takes 20 seconds, so the 52-second end of the request comes first.
  m(enforceAiUse).mockImplementation(async () => { jest.setSystemTime(START + 20_000); });
  m(getUserResume).mockResolvedValue({ resumeText: "cv", resumeFileName: "cv.pdf", contentHash: "h" });
  m(parseResumeFile).mockResolvedValue({ text: "cv" });
  m(startUpload).mockResolvedValue({ ok: true });
  m(acquireLock).mockResolvedValue(true);
  m(getCompletedInterviewFeedbacks).mockResolvedValue([{}]);
  m(getCompletedSessionScores).mockResolvedValue([]);
  m(getAnswerScoresForUser).mockResolvedValue([]);
  m(getAnswerScoresForTopic).mockResolvedValue(answered);
  m(getPracticeDay).mockResolvedValue({ question: "Q", topic: "T", status: "assigned" });
});
afterEach(() => jest.useRealTimers());

const CALLERS: [string, () => Promise<unknown>, unknown][] = [
  ["the first interview question", () => startInterview(form("resume")), generateInterviewTurn],
  ["daily practice", () => submitDailyPractice("a".repeat(200)), scorePracticeAnswer],
  ["CV planning after an upload", () => uploadCv(form("file", cvFile)), planCv],
  ["CV planning again", () => generateCv(), planCv],
  [
    "a CV topic step",
    () => {
      m(getState).mockResolvedValue({ generation: { status: "running", items: [] } });
      return generateCv();
    },
    runBatch,
  ],
  ["job match", () => analyzeJobDescription("a".repeat(400)), generateJsonText],
  ["the learning plan", () => generateMyLearningPlan(), generateLearningInsights],
  ["learning insights", () => generateMyLearningInsights(), generateLearningInsights],
  ["a revision tip", () => getMyRevisionTip("T"), generateRevisionTip],
];

it.each(CALLERS)("%s ends 52 seconds after its request started", async (_name, call, generate) => {
  m(generate).mockRejectedValue(technical());
  await call();
  expect(generate).toHaveBeenCalledTimes(1);
  const args = m(generate).mock.calls[0];
  expect(args[args.length - 1]).toEqual({ deadlineAt: START + 52_000 });
});

it("notes chat passes the start of its request", async () => {
  m(chat).mockResolvedValue({ answer: "a", sources: [] });
  await sendChat(chatRequest);
  expect(chat).toHaveBeenCalledWith("u1", "s", "hi", { startedAt: START });
});

describe("texts of a failure", () => {
  it.each([
    ["learning plan", generateMyLearningPlan, generateLearningInsights, LEARNING_PLAN_FAILED],
    ["learning insights", generateMyLearningInsights, generateLearningInsights, LEARNING_PLAN_FAILED],
    ["revision tip", () => getMyRevisionTip("T"), generateRevisionTip, REVISION_TIP_FAILED],
    ["notes sync", syncMyNotesToRag, ingestUserContent, "Failed to sync your notes"],
    ["daily practice", () => submitDailyPractice("a".repeat(200)), scorePracticeAnswer, "Could not score your answer. Please try again."],
  ])("%s never shows the exception's own text", async (_name, call, step, error) => {
    m(step).mockRejectedValue(technical());
    expect(await call()).toEqual({ success: false, error });
  });

  it.each([
    ["learning plan", generateMyLearningPlan, getCompletedInterviewFeedbacks, LEARNING_PLAN_FAILED],
    ["revision tip", () => getMyRevisionTip("T"), getAnswerScoresForTopic, REVISION_TIP_FAILED],
  ])("%s uses the same text for a database error", async (_name, call, step, error) => {
    m(step).mockRejectedValue(new Error("db-host.example refused"));
    expect(await call()).toEqual({ success: false, error });
  });

  it("job match keeps its own text", async () => {
    m(generateJsonText).mockRejectedValue(new AiUnavailableError());
    expect(await analyzeJobDescription("a".repeat(400))).toEqual({
      success: false,
      error: "The AI service is unavailable right now. Please try again later.",
    });
  });

  it("notes chat answers 503 with its own text", async () => {
    m(chat).mockRejectedValue(technical());
    const res = await sendChat(chatRequest);
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: CHAT_FAILED });
  });
});
