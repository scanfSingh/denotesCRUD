// Server-only. Reads env at call time so the switch can be tested and flipped without a rebuild.
// Deliberately not a NEXT_PUBLIC_FF_* flag: this is infrastructure routing, not a UI feature.
import { logger } from "@/lib/logger";

export interface JavaApiConfig {
  baseUrl: string;
  secret: string;
  timeoutMs: number;
}

const DEFAULT_TIMEOUT_MS = 5000;
const MIN_SECRET_BYTES = 32;
/** Registry of areas that can be served by the Java backend. A new area is one entry here, added only after its Java endpoints are deployed. */
export const JAVA_AREAS = {
  topics: "JAVA_API_TOPICS",
  notes: "JAVA_API_NOTES",
  dailyPractice: "JAVA_API_DAILY_PRACTICE",
  subjects: "JAVA_API_SUBJECTS",
  tasks: "JAVA_API_TASKS",
  topicLinks: "JAVA_API_TOPIC_LINKS",
} as const;
export type JavaSlice = keyof typeof JAVA_AREAS;
const MASTER_ENV = "JAVA_API_ENABLED";
const warned = new Set<JavaSlice>();
const warnedUnknown = new Set<JavaSlice>();

/** Exact "true" opts in; unset/empty inherits the master; anything else (including "false") is off. */
function areaOn(slice: JavaSlice): boolean {
  const name = JAVA_AREAS[slice];
  const own = process.env[name];
  if (own === "true") return true;
  if (own === undefined || own === "") return process.env[MASTER_ENV] === "true";
  if (own !== "false" && !warnedUnknown.has(slice)) {
    warnedUnknown.add(slice);
    logger.warn("javaApi/config", `${name} has an unrecognised value; treating it as off (use true or false)`);
  }
  return false;
}

function validUrl(raw: string): string | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  const localhost = u.protocol === "http:" && (u.hostname === "localhost" || u.hostname === "127.0.0.1");
  if (u.protocol !== "https:" && !localhost) return null;
  return raw.replace(/\/+$/, "");
}

/** Returns the config when the slice is on (own switch or JAVA_API_ENABLED) and the shared config is valid, else null. */
export function getJavaApiConfig(slice: JavaSlice = "topics"): JavaApiConfig | null {
  if (!areaOn(slice)) return null;
  const name = JAVA_AREAS[slice];
  const baseUrl = validUrl(process.env.JAVA_API_URL ?? "");
  const secret = process.env.JAVA_API_SECRET ?? "";
  if (!baseUrl || Buffer.byteLength(secret) < MIN_SECRET_BYTES) {
    if (!warned.has(slice)) {
      warned.add(slice);
      logger.warn("javaApi/config", `${name} is on but JAVA_API_URL or JAVA_API_SECRET is missing or invalid; using Mongo`);
    }
    return null;
  }
  const t = Number(process.env.JAVA_API_TIMEOUT_MS);
  return { baseUrl, secret, timeoutMs: Number.isFinite(t) && t > 0 ? t : DEFAULT_TIMEOUT_MS };
}

export function isJavaAreaEnabled(area: JavaSlice): boolean {
  return getJavaApiConfig(area) !== null;
}

export function isJavaTopicsEnabled(): boolean {
  return isJavaAreaEnabled("topics");
}

export function isJavaNotesEnabled(): boolean {
  return isJavaAreaEnabled("notes");
}

export function isJavaDailyPracticeEnabled(): boolean {
  return isJavaAreaEnabled("dailyPractice");
}

export function isJavaSubjectsEnabled(): boolean {
  return isJavaAreaEnabled("subjects");
}

export function isJavaTasksEnabled(): boolean {
  return isJavaAreaEnabled("tasks");
}

export function isJavaTopicLinksEnabled(): boolean {
  return isJavaAreaEnabled("topicLinks");
}
