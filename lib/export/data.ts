/**
 * Server-only reads for exports and print views. Every function takes the
 * session user id first and puts it in every filter. Errors throw, so a failed
 * read can never become an empty "successful" export. Output objects are built
 * from named fields, never by spreading documents.
 */
import { ObjectId, type Db, type Document } from "mongodb";
import client from "@/lib/mongodb";
import { normalizeSessionSettings } from "@/lib/interview/rounds";
import { answerShortfall, type AnswerShortfall } from "@/lib/interview/sessionView";
import { sanitizeStoredName } from "@/lib/privacy/publicUser";
import type { InterviewExport, LearningPlanExport, ReportCardExport } from "./markdown";
import type { Library, NoteRow, SubjectRow, TopicRow } from "./paths";

export const MAX_SOURCE_BYTES = 100 * 1024 * 1024;

export class ExportTooLargeError extends Error {
  constructor() {
    super("Export is too large");
    this.name = "ExportTooLargeError";
  }
}

export function isValidId(id: unknown): id is string {
  return typeof id === "string" && /^[0-9a-fA-F]{24}$/.test(id);
}

async function getDb(): Promise<Db> {
  return (await client.connect()).db();
}

const text = (v: unknown): string => (typeof v === "string" ? v : "");
const list = <T = unknown>(v: unknown): T[] => (Array.isArray(v) ? (v as T[]) : []);
const optionalId = (v: unknown) => (v ? String(v) : undefined);

const toSubject = (d: Document): SubjectRow => ({ id: String(d._id), title: text(d.title) });

const toTopic = (d: Document): TopicRow => ({
  id: String(d._id),
  title: text(d.title),
  description: text(d.description),
  subjectId: optionalId(d.subjectId),
  parentTopicId: optionalId(d.parentTopicId),
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});

const toNote = (d: Document): NoteRow => ({
  id: String(d._id),
  title: text(d.title),
  content: text(d.content),
  summary: text(d.summary),
  transcription: text(d.transcription),
  topicId: optionalId(d.topicId),
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});

interface LoadedInterview extends InterviewExport {
  round: string;
  mode: string;
  excludedFromVerdict?: true;
  /** Only on an interview stored as excluded: why it does not count. */
  tooFewAnswers?: AnswerShortfall;
}

const toInterview = (d: Document): LoadedInterview => {
  const { round, mode } = normalizeSessionSettings(d);
  const shortfall =
    d.excludedFromVerdict === true
      ? answerShortfall({ mode: d.mode, turns: list(d.turns), minAnswersForVerdict: d.minAnswersForVerdict })
      : null;
  return {
    id: String(d._id),
    role: text(d.role),
    difficulty: text(d.difficulty),
    durationMinutes: Number(d.durationMinutes) || 0,
    createdAt: d.createdAt,
    completedAt: d.completedAt,
    skills: list<string>(d.skills),
    status: text(d.status),
    round,
    mode,
    ...(d.excludedFromVerdict === true ? { excludedFromVerdict: true as const } : {}),
    ...(shortfall ? { tooFewAnswers: shortfall } : {}),
    feedback: d.feedback
      ? {
          summary: text(d.feedback.summary),
          strengths: list<string>(d.feedback.strengths),
          improvements: list<string>(d.feedback.improvements),
          score: Number(d.feedback.score) || 0,
        }
      : undefined,
    turns: list<Document>(d.turns).map((t) => ({
      question: text(t.question),
      answer: text(t.answer) || undefined,
      bestScore: typeof t.bestScore === "number" ? t.bestScore : undefined,
    })),
  };
};

async function find(db: Db, name: string, filter: Document, projection?: Document): Promise<Document[]> {
  return db.collection(name).find(filter, projection ? { projection } : undefined).toArray();
}

async function subjectsAndTopics(db: Db, uid: ObjectId) {
  const [subjects, topics] = await Promise.all([
    find(db, "subjects", { userId: uid }),
    find(db, "topics", { userId: uid }),
  ]);
  return { subjects: subjects.map(toSubject), topics: topics.map(toTopic) };
}

export async function loadLibrary(userId: string): Promise<Library> {
  const db = await getDb();
  const uid = new ObjectId(userId);
  const [rest, notes] = await Promise.all([subjectsAndTopics(db, uid), find(db, "notes", { userId: uid })]);
  return { ...rest, notes: notes.map(toNote) };
}

/** One of the user's own notes with the subjects and topics needed to label it, or null. */
export async function loadNote(userId: string, noteId: string) {
  if (!isValidId(noteId)) return null;
  const db = await getDb();
  const uid = new ObjectId(userId);
  const doc = await db.collection("notes").findOne({ _id: new ObjectId(noteId), userId: uid });
  if (!doc) return null;
  return { note: toNote(doc), ...(await subjectsAndTopics(db, uid)) };
}

/** One of the user's own topics (shared topics never match), or null. */
export async function loadTopic(userId: string, topicId: string) {
  if (!isValidId(topicId)) return null;
  const db = await getDb();
  const uid = new ObjectId(userId);
  const doc = await db.collection("topics").findOne({ _id: new ObjectId(topicId), userId: uid });
  if (!doc) return null;
  return { topic: toTopic(doc), ...(await subjectsAndTopics(db, uid)) };
}

export async function loadInterview(userId: string, sessionId: string) {
  if (!isValidId(sessionId)) return null;
  const db = await getDb();
  const doc = await db
    .collection("interviewSessions")
    .findOne({ _id: new ObjectId(sessionId), userId: new ObjectId(userId) }, { projection: { resumeText: 0 } });
  return doc ? toInterview(doc) : null;
}

export async function loadLearningPlan(userId: string): Promise<LearningPlanExport | null> {
  const db = await getDb();
  const doc = await db.collection("interviewInsights").findOne({ _id: new ObjectId(userId) });
  if (!doc) return null;
  return {
    overallSummary: text(doc.overallSummary),
    generatedAt: doc.generatedAt,
    topics: list<Document>(doc.topics).map((t) => ({
      topic: text(t.topic),
      reason: text(t.reason),
      priority: text(t.priority),
      steps: list<string>(t.steps),
      done: Boolean(t.done),
    })),
  };
}

const toReportCard = (d: Document): ReportCardExport => ({
  displayName: text(d.displayName),
  role: text(d.role),
  difficulty: text(d.difficulty),
  displayAverage: text(d.displayAverage),
  verifiedAt: d.verifiedAt,
  interviewsCount: Number(d.interviewsCount) || 0,
  questionsCount: Number(d.questionsCount) || 0,
  openToWork: Boolean(d.openToWork),
  openToWorkNote: text(d.openToWorkNote) || undefined,
  linkedinUrl: text(d.linkedinUrl) || undefined,
  skills: list<Document>(d.skills).map((s) => ({ topic: text(s.topic), level: text(s.level), score: Number(s.score) || 0 })),
  scores: list<Document>(d.scores).map((s) => ({ score: Number(s.score) || 0, completedAt: text(s.completedAt) })),
});

/** Rough size of the text held in memory, for the 413 limit. */
function sourceSize(value: unknown): number {
  if (typeof value === "string") return Buffer.byteLength(value);
  if (!value || typeof value !== "object" || value instanceof Date) return 0;
  let total = 0;
  for (const v of Object.values(value)) total += sourceSize(v);
  return total;
}

export function assertWithinSizeLimit(data: unknown, limit = MAX_SOURCE_BYTES): void {
  if (sourceSize(data) > limit) throw new ExportTooLargeError();
}

export async function loadAllData(userId: string) {
  const db = await getDb();
  const uid = new ObjectId(userId);
  const [library, interviews, learningPlan, cards, resume, tasks, days, streak, scores, jobMatch, chats, user] =
    await Promise.all([
      loadLibrary(userId),
      find(db, "interviewSessions", { userId: uid }, { resumeText: 0 }),
      loadLearningPlan(userId),
      find(db, "reportCards", { userId: uid }),
      db.collection("userResumes").findOne({ _id: uid }),
      find(db, "tasks", { $or: [{ userId: uid }, { createdBy: uid }] }),
      find(db, "dailyPractice", { userId: uid }),
      db.collection("dailyPracticeStreaks").findOne({ _id: uid }),
      find(db, "interviewAnswerScores", { userId: uid }),
      db.collection<{ _id: string }>("jobMatches").findOne({ _id: userId }),
      find(db, "rag_chat_sessions", { userId }),
      db.collection("users").findOne({ _id: uid }, { projection: { _id: 0, name: 1, email: 1, createdAt: 1 } }),
    ]);

  return {
    library,
    interviews: interviews.map(toInterview),
    learningPlan,
    reportCard: cards[0] ? toReportCard(cards[0]) : null,
    resumeText: text(resume?.resumeText),
    tasks: tasks.map((t) => ({
      title: text(t.title),
      description: text(t.description),
      completed: Boolean(t.completed),
      // Other people appear by display name only (older names may be email addresses).
      assignedToName: sanitizeStoredName(t.assignedToName) || undefined,
      deadline: t.deadline,
      createdAt: t.createdAt,
      updatedAt: t.updatedAt,
    })),
    dailyPractice: {
      streak: streak ? { current: streak.current, best: streak.best, lastDay: streak.lastDay } : null,
      days: days.map((d) => ({
        day: d.day,
        topic: d.topic,
        question: d.question,
        status: d.status,
        answer: d.answer,
        score: d.score,
        feedback: d.feedback,
        createdAt: d.createdAt,
        completedAt: d.completedAt,
      })),
    },
    answerScores: scores.map((s) => ({
      question: s.question,
      answer: s.answer,
      topic: s.topic,
      score: s.score,
      feedback: s.feedback,
      tip: s.tip,
      mode: s.mode ?? "real",
      createdAt: s.createdAt,
    })),
    jobMatch: jobMatch
      ? ((d: Document) => ({
          role: d.role,
          level: d.level,
          requiredSkills: list<string>(d.requiredSkills),
          matched: list<Document>(d.matched).map((m) => ({ skill: m.skill, source: m.source })),
          gaps: list<Document>(d.gaps).map((g) => ({ skill: g.skill, reason: g.reason, averageScore: g.averageScore })),
          plan: list<string>(d.plan),
          createdAt: d.createdAt,
        }))(jobMatch as Document)
      : null,
    chatHistory: chats.map((c) => ({
      updatedAt: c.updatedAt,
      messages: list<Document>(c.messages).map((m) => ({ role: m.role, content: m.content })),
    })),
    profile: { name: text(user?.name), email: text(user?.email), createdAt: user?.createdAt },
  };
}

export type AllData = Awaited<ReturnType<typeof loadAllData>>;
