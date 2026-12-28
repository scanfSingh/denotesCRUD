/** @jest-environment node */
import JSZip from "jszip";
import { fakeMongo, hex, oid, OTHER, OWNER } from "@/lib/export/__testutils__/fakeDb";

const mockDb = fakeMongo();
const mockAuth = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockDb.client.connect() } }));
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: async () => ({ downloads: { enabled: true } }) }));
jest.mock("@/lib/security/authRateLimit", () => ({
  hashKey: (v: string) => v,
  consumeAuthLimit: async () => ({ allowed: true, count: 1 }),
}));
jest.mock("@/lib/logger", () => ({ logError: jest.fn() }));

import { GET as getNote } from "../notes/[id]/route";
import { GET as getTopic } from "../topics/[id]/route";
import { GET as getNotesZip } from "../notes/route";
import { GET as getAll } from "../all/route";

const NOTE = hex(1);
const TOPIC = hex(2);
const FOREIGN_NOTE = hex(3);
const FOREIGN_TOPIC = hex(4);

const req = () => new Request(`http://x/api/export?userId=${OTHER}`);
const ctx = (id: string) => ({ params: Promise.resolve({ id }) });
const unzip = async (res: Response) => JSZip.loadAsync(await res.arrayBuffer());

beforeEach(() => {
  mockDb.reset();
  mockAuth.mockResolvedValue({ user: { id: OWNER } });
  const mine = oid(OWNER);
  const theirs = oid(OTHER);
  Object.assign(mockDb.data, {
    subjects: [{ _id: oid(hex(5)), userId: mine, title: "Backend" }],
    topics: [
      { _id: oid(TOPIC), userId: mine, title: "Caching", subjectId: hex(5), description: "<p><strong>ttl</strong></p>" },
      { _id: oid(FOREIGN_TOPIC), userId: theirs, title: "FOREIGN" },
    ],
    notes: [
      { _id: oid(NOTE), userId: mine, title: "Mémo", content: "body", topicId: TOPIC, createdAt: new Date("2026-01-01") },
      { _id: oid(FOREIGN_NOTE), userId: theirs, title: "FOREIGN", content: "FOREIGN" },
    ],
    users: [
      { _id: mine, name: "Me", email: "me@example.com", password: "SENTINEL_HASH", resetToken: "SENTINEL_TOKEN" },
      { _id: theirs, name: "Them", email: "them@example.com" },
    ],
    tasks: [
      { userId: mine, createdBy: mine, assignedTo: theirs, assignedToName: "them@example.com", title: "My task" },
      { userId: theirs, createdBy: theirs, assignedTo: mine, title: "FOREIGN" },
    ],
    interviewSessions: [
      { _id: oid(hex(6)), userId: mine, role: "Engineer", status: "completed", resumeText: "x", createdAt: new Date("2026-03-04"), turns: [] },
      { _id: oid(hex(7)), userId: theirs, role: "FOREIGN", turns: [] },
    ],
    interviewInsights: [{ _id: mine, overallSummary: "plan", topics: [] }],
    reportCards: [{ userId: mine, displayName: "Me", slug: "me", scores: [], skills: [] }],
    userResumes: [{ _id: mine, resumeText: "my resume" }],
    dailyPractice: [{ userId: mine, day: "2026-01-01", question: "q" }],
    dailyPracticeStreaks: [{ _id: mine, current: 1, best: 2, lastDay: "2026-01-01" }],
    interviewAnswerScores: [{ userId: mine, question: "q", sessionId: oid(hex(6)) }],
    jobMatches: [{ _id: OWNER, role: "r" }],
    rag_chat_sessions: [
      { _id: `${OWNER}:s`, userId: OWNER, messages: [{ role: "user", content: "hi" }] },
      { _id: `${OTHER}:s`, userId: OTHER, messages: [{ role: "user", content: "FOREIGN" }] },
    ],
  });
});

it("downloads one note with its topic and subject", async () => {
  const res = await getNote(req(), ctx(NOTE));
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Type")).toContain("text/markdown");
  expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename="M_mo.md"; filename*=UTF-8''M%C3%A9mo.md`);
  const body = await res.text();
  expect(body).toContain('subject: "Backend"');
  expect(body).toContain('topic: "Caching"');
  expect(body).toContain("## Content\n\nbody");
});

it("downloads one topic", async () => {
  const res = await getTopic(req(), ctx(TOPIC));
  expect(res.status).toBe(200);
  expect(await res.text()).toContain("**ttl**");
});

it("answers foreign, missing and malformed ids the same way", async () => {
  const responses = await Promise.all([
    getNote(req(), ctx(FOREIGN_NOTE)),
    getNote(req(), ctx(hex(99))),
    getNote(req(), ctx("bad")),
    getTopic(req(), ctx(FOREIGN_TOPIC)),
    getTopic(req(), ctx("bad")),
  ]);
  const results = await Promise.all(responses.map(async (r) => `${r.status} ${await r.text()}`));
  expect(new Set(results)).toEqual(new Set(['404 {"error":"Not found"}']));
});

it("zips all notes", async () => {
  const res = await getNotesZip(req());
  expect(res.status).toBe(200);
  expect(res.headers.get("Content-Disposition")).toMatch(/denotes-notes-\d{4}-\d{2}-\d{2}\.zip/);
  const zip = await unzip(res);
  expect(Object.keys(zip.files).filter((n) => !zip.files[n].dir).sort()).toEqual([
    "Backend/Caching/Mémo.md",
    "Backend/Caching/_topic.md",
    "README.md",
  ]);
});

it("zips all the user's data and nothing else", async () => {
  const res = await getAll(req());
  expect(res.status).toBe(200);
  const zip = await unzip(res);
  const files = Object.keys(zip.files).filter((n) => !zip.files[n].dir);
  expect(files.sort()).toEqual(
    [
      "data/answer-scores.json",
      "data/chat-history.json",
      "data/daily-practice.json",
      "data/job-match.json",
      "data/profile.json",
      "data/tasks.json",
      "interviews/2026-03-04 Engineer.md",
      "learning-plan.md",
      "notes/Backend/Caching/Mémo.md",
      "notes/Backend/Caching/_topic.md",
      "notes/README.md",
      "report-card.md",
      "resume.txt",
    ].sort()
  );
  const everything = (await Promise.all(files.map((f) => zip.files[f].async("string")))).join("\n");
  for (const absent of ["SENTINEL", "them@example.com", "FOREIGN", OTHER, OWNER]) {
    expect(everything).not.toContain(absent);
  }
  expect(everything).toContain("me@example.com");
});

it.each(["notes", "topics", "subjects"])("gives 500 and no attachment when %s cannot be read", async (collection) => {
  mockDb.fail(collection);
  for (const res of [await getNotesZip(req()), await getAll(req())]) {
    expect(res.status).toBe(500);
    expect(res.headers.get("Content-Disposition")).toBeNull();
    expect((await res.json()).error).toMatch(/failed/);
  }
});

it("gives 413 when the source text is too large", async () => {
  const chunk = "x".repeat(1024 * 1024);
  mockDb.data.notes = Array.from({ length: 101 }, (_, i) => ({ _id: oid(hex(100 + i)), userId: oid(OWNER), title: "n", content: chunk }));
  const res = await getNotesZip(req());
  expect(res.status).toBe(413);
  expect(res.headers.get("Content-Disposition")).toBeNull();
});
