import { render, screen } from "@testing-library/react";
import { fakeMongo, hex, oid, OTHER, OWNER } from "@/lib/export/__testutils__/fakeDb";

const mockDb = fakeMongo();
const mockAuth = jest.fn();
const mockFlags = jest.fn();
const mockCard = jest.fn();
const mockCardEnabled = jest.fn();
const mockScores = jest.fn();

// jsdom resolves bson's browser ESM build, which Jest can't load; the CJS build needs TextEncoder.
jest.mock("bson", () => {
  const { TextEncoder, TextDecoder } = jest.requireActual("util");
  Object.assign(global, { TextEncoder, TextDecoder });
  return jest.requireActual("../../../node_modules/bson/lib/bson.cjs");
});
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockFlags() }));
jest.mock("@/lib/interview/answerScoreStore", () => ({ getAnswerScoresForSession: (...a: unknown[]) => mockScores(...a) }));
jest.mock("@/lib/logger", () => ({ logError: jest.fn() }));
jest.mock("@/lib/reportCard/store", () => ({ getMyReportCard: (...a: unknown[]) => mockCard(...a) }));
jest.mock("@/lib/reportCard/enabled", () => ({ isReportCardEnabled: () => mockCardEnabled() }));
jest.mock("next/navigation", () => ({
  notFound: () => {
    throw new Error("NOT_FOUND");
  },
  redirect: (to: string) => {
    throw new Error(`REDIRECT ${to}`);
  },
}));

import { MESSAGES } from "@/lib/interview/messages";
import ReportsLayout from "../layout";
import InterviewPage, { generateMetadata } from "../interview/[id]/page";
import PlanPage from "../learning-plan/page";
import CardPage from "../report-card/page";

const SESSION = hex(1);
const interview = (id = SESSION) => InterviewPage({ params: Promise.resolve({ id }) });
const pages: [string, () => Promise<unknown>][] = [
  ["layout", () => ReportsLayout({ children: null })],
  ["interview", () => interview()],
  ["learning plan", () => PlanPage()],
  ["report card", () => CardPage()],
];
const flags = (over: Record<string, unknown> = {}) => ({
  interview: { enabled: true, learningPlan: true },
  ...over,
});

beforeEach(() => {
  mockDb.reset();
  mockAuth.mockResolvedValue({ user: { id: OWNER } });
  mockFlags.mockResolvedValue(flags());
  mockCardEnabled.mockResolvedValue(true);
  mockScores.mockReset().mockResolvedValue([]);
  mockCard.mockResolvedValue({
    active: true,
    displayName: "Sam",
    role: "Engineer",
    difficulty: "medium",
    displayAverage: "8.4",
    verifiedAt: new Date("2026-05-01"),
    interviewsCount: 5,
    questionsCount: 20,
    openToWork: false,
    skills: [{ topic: "SQL", level: "Strong", score: 8 }],
    scores: [{ score: 9, completedAt: "2026-04-01T00:00:00Z" }],
  });
  mockDb.data.interviewSessions = [
    {
      _id: oid(SESSION),
      userId: oid(OWNER),
      role: "Engineer",
      difficulty: "medium",
      durationMinutes: 30,
      status: "completed",
      createdAt: new Date("2026-12-21"),
      feedback: { summary: "Solid <script>", strengths: ["Structured"], improvements: ["Trade-offs"], score: 7 },
      turns: [{ question: "How to invalidate?", answer: "With a TTL" }],
    },
    { _id: oid(hex(2)), userId: oid(OTHER), feedback: { score: 1 }, turns: [] },
  ];
  mockDb.data.interviewInsights = [
    { _id: oid(OWNER), overallSummary: "Focus on caching", topics: [{ topic: "Caching", reason: "weak", priority: "high", steps: ["Read"] }] },
  ];
});

it.each(pages)("%s: redirects to /login signed out", async (_name, page) => {
  mockAuth.mockResolvedValue(null);
  await expect(page()).rejects.toThrow("REDIRECT /login");
});

it.each(pages)("%s: renders for a signed-in user", async (_name, page) => {
  await expect(page()).resolves.toBeDefined();
});

it("shows every part of the interview report", async () => {
  const { container } = render(await interview());
  for (const part of [
    "Interview report: Engineer",
    "21 Dec 2026 · medium · 30 min · score 7/10",
    "Solid <script>",
    "Structured",
    "Trade-offs",
    "Q: How to invalidate?",
    "A: With a TTL",
  ]) {
    expect(screen.getByText(part)).toBeInTheDocument();
  }
  expect(container.querySelector("script")).toBeNull();
  expect((await generateMetadata({ params: Promise.resolve({ id: SESSION }) })).title).toContain("Engineer");
});

it.each([hex(2), hex(9), "bad"])("treats interview %s as not found", async (id) => {
  await expect(interview(id)).rejects.toThrow("NOT_FOUND");
});

it("shows the learning plan, or not found without one", async () => {
  render(await PlanPage());
  expect(screen.getByText("Focus on caching")).toBeInTheDocument();
  expect(screen.getByRole("heading", { name: "Caching" })).toBeInTheDocument();
  mockDb.data.interviewInsights = [];
  await expect(PlanPage()).rejects.toThrow("NOT_FOUND");
});

it("shows the user's own active report card", async () => {
  render(await CardPage());
  expect(screen.getByRole("heading", { name: "Report card: Sam" })).toBeInTheDocument();
  expect(screen.getByText("SQL: Strong")).toBeInTheDocument();
  expect(mockCard).toHaveBeenCalledWith(OWNER);
});

it.each([null, { active: false }])("has no report card page for %p", async (card) => {
  mockCard.mockResolvedValue(card);
  await expect(CardPage()).rejects.toThrow("NOT_FOUND");
});

it("has no report card page, and reads no card, when the gate is off", async () => {
  mockCardEnabled.mockResolvedValue(false);
  mockCard.mockClear();
  await expect(CardPage()).rejects.toThrow("NOT_FOUND");
  expect(mockCard).not.toHaveBeenCalled();
});

it("notes on the interview report that it does not count, only when excluded", async () => {
  const { unmount } = render(await interview());
  expect(screen.queryByText(MESSAGES.notCounted)).toBeNull();
  unmount();
  mockDb.data.interviewSessions[0].excludedFromVerdict = true;
  render(await interview());
  expect(screen.getByText(MESSAGES.notCounted)).toBeInTheDocument();
});

describe("scores beside the answers", () => {
  const row = { turnIndex: 0, question: "How to invalidate?", answer: "With a TTL", score: 4, tip: "Mention events." };
  const items = () => screen.getAllByText(/^Q: /).map((q) => q.closest("li")?.textContent);
  beforeEach(() => {
    mockFlags.mockResolvedValue(flags({ interview: { enabled: true, learningPlan: true, progressTracking: true } }));
    mockDb.data.interviewSessions[0].turns = [
      { question: "Skipped?" },
      { question: "How to invalidate?", answer: "With a TTL", bestScore: 4 },
      { question: "Why?", answer: "Speed" },
    ];
    mockScores.mockResolvedValue([row]);
  });

  it("shows the score and tip after their answer, and says which answer has none", async () => {
    render(await interview());
    expect(items()).toEqual([
      "Q: Skipped?",
      "Q: How to invalidate?A: With a TTLScore: 4/10Tip: Mention events.",
      "Q: Why?A: SpeedNot scored",
    ]);
    expect(screen.queryByText(MESSAGES.scoresUnavailable)).toBeNull();
    expect(mockScores).toHaveBeenCalledWith(OWNER, SESSION);
  });

  it("shows the score, not a best line, for practice", async () => {
    mockDb.data.interviewSessions[0].mode = "practice";
    render(await interview());
    expect(items()[1]).toContain("Score: 4/10");
    expect(screen.queryByText(/^Best/)).toBeNull();
  });

  it("opens without scores when they cannot be read, and says so once", async () => {
    mockScores.mockRejectedValue(new Error("db down"));
    render(await interview());
    expect(screen.getAllByText(MESSAGES.scoresUnavailable)).toHaveLength(1);
    expect(items()).toEqual(["Q: Skipped?", "Q: How to invalidate?A: With a TTL", "Q: Why?A: Speed"]);
  });

  it("has no new lines and reads no scores with the scores flag off", async () => {
    mockFlags.mockResolvedValue(flags());
    render(await interview());
    expect(items()).toEqual(["Q: Skipped?", "Q: How to invalidate?A: With a TTL", "Q: Why?A: Speed"]);
    expect(screen.queryByText(MESSAGES.scoresUnavailable)).toBeNull();
    expect(mockScores).not.toHaveBeenCalled();
  });
});

it("notes on the interview report that it has too few answers, only with the verdict on", async () => {
  Object.assign(mockDb.data.interviewSessions[0], { excludedFromVerdict: true, minAnswersForVerdict: 5 });
  const text = "This interview doesn't count towards Job ready. It has 1 answer and needs at least 5.";
  const on = { enabled: true, learningPlan: true, progressTracking: true, jobReadyVerdict: true };
  mockFlags.mockResolvedValue(flags({ interview: on }));
  const { unmount } = render(await interview());
  expect(screen.getByText(text)).toBeInTheDocument();
  expect(screen.queryByText(MESSAGES.notCounted)).toBeNull();
  unmount();
  for (const off of ["progressTracking", "jobReadyVerdict"]) {
    mockFlags.mockResolvedValue(flags({ interview: { ...on, [off]: false } }));
    const view = render(await interview());
    expect(screen.queryByText(/count towards Job ready/)).toBeNull();
    view.unmount();
  }
});
