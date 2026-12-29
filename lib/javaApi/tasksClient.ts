// Server-only wrappers for the Java tasks API. Maps JSON to the app's `Task` shape.
import type { Task } from "@/app/actions";
import { javaFetch } from "./client";

/** Normalised values computed by the Next action; Java stores them as received. */
export interface TaskInput {
  title: string;
  description: string;
  /** Only sent by update. Absent means false (the form lacked "true"). */
  completed?: boolean;
  /** `normalizeAssigneeId` of the form value (trimmed, lower-case hex); omitted when blank. */
  assignedTo?: string;
  /** Epoch ms of `new Date(deadline)`; 0 for an Invalid Date; omitted when no deadline was given. */
  deadlineMs?: number;
}

/** Present only when Mongo mode would send an assignment email. */
export interface TaskNotify {
  to: string;
  toName: string;
  fromName: string;
}

interface TaskJson {
  _id: string;
  title: string;
  description?: string;
  completed: boolean;
  assignedTo?: string;
  assignedToName?: string;
  createdBy?: string;
  createdByName?: string;
  deadline?: string;
  createdAt?: string;
  updatedAt?: string;
}

/** Raw mapping; the action layer applies `sanitizeStoredName(...)` / `"Unknown"` exactly as the Mongo path does. */
export function toTask(j: TaskJson): Task {
  const t: Task = {
    _id: j._id,
    title: j.title,
    description: j.description as string,
    completed: j.completed,
  };
  if (j.assignedTo) t.assignedTo = j.assignedTo;
  if (j.assignedToName) t.assignedToName = j.assignedToName;
  if (j.createdBy) t.createdBy = j.createdBy;
  if (j.createdByName) t.createdByName = j.createdByName;
  if (j.deadline) t.deadline = new Date(j.deadline);
  if (j.createdAt) t.createdAt = new Date(j.createdAt);
  if (j.updatedAt) t.updatedAt = new Date(j.updatedAt);
  return t;
}

const enc = encodeURIComponent;
const slice = "tasks" as const;

function notifyOf(r: { notify?: TaskNotify } | null): TaskNotify | undefined {
  const n = r?.notify;
  if (n && typeof n.to === "string" && typeof n.toName === "string" && typeof n.fromName === "string") return n;
  return undefined;
}

export async function javaCreateTask(userId: string, input: TaskInput): Promise<{ id: string; notify?: TaskNotify }> {
  const r = await javaFetch<{ id: string; notify?: TaskNotify }>({ method: "POST", path: "/api/v1/tasks", userId, body: input, slice });
  if (!r || typeof r.id !== "string") throw new Error("invalid create response");
  return { id: r.id, notify: notifyOf(r) };
}

export async function javaListTasks(userId: string): Promise<Task[]> {
  const r = await javaFetch<TaskJson[]>({ method: "GET", path: "/api/v1/tasks", userId, slice });
  if (!Array.isArray(r)) throw new Error("invalid list response");
  return r.map(toTask);
}

export async function javaUpdateTask(userId: string, id: string, input: TaskInput): Promise<{ notify?: TaskNotify }> {
  const r = await javaFetch<{ notify?: TaskNotify }>({ method: "PUT", path: `/api/v1/tasks/${enc(id)}`, userId, body: input, slice });
  return { notify: notifyOf(r) };
}

/** `completed` is the target value, already inverted by the caller. */
export async function javaSetTaskCompleted(userId: string, id: string, completed: boolean): Promise<void> {
  await javaFetch({ method: "PUT", path: `/api/v1/tasks/${enc(id)}/completed`, userId, body: { completed }, slice });
}

export async function javaDeleteTask(userId: string, id: string): Promise<void> {
  await javaFetch({ method: "DELETE", path: `/api/v1/tasks/${enc(id)}`, userId, slice });
}
