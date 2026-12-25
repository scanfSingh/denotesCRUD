// Server-only wrappers for the Java topics API. Maps JSON to the app's `Topic` shape.
import type { Topic } from "@/app/actions";
import { javaFetch, JavaApiHttpError } from "./client";

export interface TopicInput {
  title: string;
  description?: string;
  parentTopicId?: string;
  subjectId?: string;
}

interface TopicJson {
  _id: string;
  title: string;
  description?: string;
  linkedTopics?: string[];
  parentTopicId?: string | null;
  subjectId?: string | null;
  source?: "cv";
  cvKey?: string;
  createdAt?: string;
  updatedAt?: string;
}

export function toTopic(j: TopicJson): Topic {
  const t: Topic = {
    _id: j._id,
    title: j.title,
    description: j.description || "",
    linkedTopics: j.linkedTopics ?? [],
  };
  if (j.parentTopicId) t.parentTopicId = j.parentTopicId;
  if (j.subjectId) t.subjectId = j.subjectId;
  if (j.source === "cv") {
    t.source = "cv";
    t.cvKey = j.cvKey;
  }
  if (j.createdAt) t.createdAt = new Date(j.createdAt);
  if (j.updatedAt) t.updatedAt = new Date(j.updatedAt);
  return t;
}

const enc = encodeURIComponent;

export async function javaCreateTopic(userId: string, input: TopicInput): Promise<{ id: string }> {
  const r = await javaFetch<{ id: string }>({ method: "POST", path: "/api/v1/topics", userId, body: input });
  if (!r || typeof r.id !== "string") throw new Error("invalid create response");
  return r;
}

export async function javaListTopics(userId: string): Promise<Topic[]> {
  const r = await javaFetch<TopicJson[]>({ method: "GET", path: "/api/v1/topics", userId });
  if (!Array.isArray(r)) throw new Error("invalid list response");
  return r.map(toTopic);
}

/** Returns null for 400/404 (same as the Mongo path, where bad ids and misses give null). */
export async function javaGetTopic(userId: string, id: string): Promise<Topic | null> {
  try {
    const r = await javaFetch<TopicJson>({ method: "GET", path: `/api/v1/topics/${enc(id)}`, userId });
    return r ? toTopic(r) : null;
  } catch (e) {
    if (e instanceof JavaApiHttpError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}

export async function javaUpdateTopic(userId: string, id: string, input: TopicInput): Promise<void> {
  await javaFetch({ method: "PUT", path: `/api/v1/topics/${enc(id)}`, userId, body: input });
}

export async function javaDeleteTopic(
  userId: string,
  id: string
): Promise<{ source?: string; cvKey?: string; cvKeys?: string[] }> {
  const r = await javaFetch<{ source?: string; cvKey?: string; cvKeys?: string[] }>({
    method: "DELETE",
    path: `/api/v1/topics/${enc(id)}`,
    userId,
  });
  return r ?? {};
}
