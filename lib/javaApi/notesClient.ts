// Server-only wrappers for the Java notes API. Maps JSON to the app's `Note` shape.
import type { Note } from "@/app/actions";
import { javaFetch, JavaApiHttpError } from "./client";

export interface NoteInput {
  title: string;
  content?: string;
  summary?: string;
  transcription?: string;
  topicId?: string | null;
}

interface NoteJson {
  _id: string;
  title: string;
  content?: string;
  summary?: string;
  transcription?: string;
  topicId?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export function toNote(j: NoteJson): Note {
  const n: Note = {
    _id: j._id,
    title: j.title,
    content: j.content || "",
    summary: j.summary || "",
    transcription: j.transcription || "",
  };
  if (j.topicId) n.topicId = j.topicId;
  if (j.createdAt) n.createdAt = new Date(j.createdAt);
  if (j.updatedAt) n.updatedAt = new Date(j.updatedAt);
  return n;
}

const enc = encodeURIComponent;
const slice = "notes" as const;

export async function javaCreateNote(userId: string, input: NoteInput): Promise<{ id: string }> {
  const r = await javaFetch<{ id: string }>({ method: "POST", path: "/api/v1/notes", userId, body: input, slice });
  if (!r || typeof r.id !== "string") throw new Error("invalid create response");
  return r;
}

export async function javaListNotes(userId: string): Promise<Note[]> {
  const r = await javaFetch<NoteJson[]>({ method: "GET", path: "/api/v1/notes", userId, slice });
  if (!Array.isArray(r)) throw new Error("invalid list response");
  return r.map(toNote);
}

/** Returns null for 400/404 (same as the Mongo path, where bad ids and misses give null). */
export async function javaGetNote(userId: string, id: string): Promise<Note | null> {
  try {
    const r = await javaFetch<NoteJson>({ method: "GET", path: `/api/v1/notes/${enc(id)}`, userId, slice });
    return r ? toNote(r) : null;
  } catch (e) {
    if (e instanceof JavaApiHttpError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

export async function javaUpdateNote(userId: string, id: string, input: NoteInput): Promise<void> {
  await javaFetch({ method: "PUT", path: `/api/v1/notes/${enc(id)}`, userId, body: input, slice });
}

export async function javaDeleteNote(userId: string, id: string): Promise<void> {
  await javaFetch({ method: "DELETE", path: `/api/v1/notes/${enc(id)}`, userId, slice });
}
