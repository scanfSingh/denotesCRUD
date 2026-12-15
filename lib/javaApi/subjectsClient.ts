// Server-only wrappers for the Java subjects API. Maps JSON to the app's `Subject` shape.
import type { Subject } from "@/app/actions";
import { javaFetch, JavaApiHttpError } from "./client";

export interface SubjectInput {
  title: string;
  description: string;
  color: string;
}

interface SubjectJson {
  _id: string;
  title: string;
  description?: string;
  color?: string;
  source?: "cv";
  createdAt?: string;
  updatedAt?: string;
}

export function toSubject(j: SubjectJson): Subject {
  const s: Subject = {
    _id: j._id,
    title: j.title,
    description: j.description || "",
    color: j.color || "#6366f1",
  };
  if (j.source === "cv") s.source = "cv";
  if (j.createdAt) s.createdAt = new Date(j.createdAt);
  if (j.updatedAt) s.updatedAt = new Date(j.updatedAt);
  return s;
}

const enc = encodeURIComponent;
const slice = "subjects" as const;

export async function javaCreateSubject(userId: string, input: SubjectInput): Promise<{ id: string }> {
  const r = await javaFetch<{ id: string }>({ method: "POST", path: "/api/v1/subjects", userId, body: input, slice });
  if (!r || typeof r.id !== "string") throw new Error("invalid create response");
  return r;
}

export async function javaListSubjects(userId: string): Promise<Subject[]> {
  const r = await javaFetch<SubjectJson[]>({ method: "GET", path: "/api/v1/subjects", userId, slice });
  if (!Array.isArray(r)) throw new Error("invalid list response");
  return r.map(toSubject);
}

/** Returns null for 400/404 (same as the Mongo path, where bad ids and misses give null). */
export async function javaGetSubject(userId: string, id: string): Promise<Subject | null> {
  try {
    const r = await javaFetch<SubjectJson>({ method: "GET", path: `/api/v1/subjects/${enc(id)}`, userId, slice });
    return r ? toSubject(r) : null;
  } catch (e) {
    if (e instanceof JavaApiHttpError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

export async function javaUpdateSubject(userId: string, id: string, input: SubjectInput): Promise<void> {
  await javaFetch({ method: "PUT", path: `/api/v1/subjects/${enc(id)}`, userId, body: input, slice });
}

export async function javaDeleteSubject(userId: string, id: string): Promise<void> {
  await javaFetch({ method: "DELETE", path: `/api/v1/subjects/${enc(id)}`, userId, slice });
}
