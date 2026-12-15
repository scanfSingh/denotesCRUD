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
export type JavaSlice = "topics" | "notes" | "dailyPractice";
const SWITCH_ENV: Record<JavaSlice, string> = {
  topics: "JAVA_API_TOPICS",
  notes: "JAVA_API_NOTES",
  dailyPractice: "JAVA_API_DAILY_PRACTICE",
};
const warned: Record<JavaSlice, boolean> = { topics: false, notes: false, dailyPractice: false };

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

/** Returns the config when the slice's switch is on and the shared config is valid, else null. */
export function getJavaApiConfig(slice: JavaSlice = "topics"): JavaApiConfig | null {
  const name = SWITCH_ENV[slice];
  if (process.env[name] !== "true") return null;
  const baseUrl = validUrl(process.env.JAVA_API_URL ?? "");
  const secret = process.env.JAVA_API_SECRET ?? "";
  if (!baseUrl || Buffer.byteLength(secret) < MIN_SECRET_BYTES) {
    if (!warned[slice]) {
      warned[slice] = true;
      logger.warn("javaApi/config", `${name} is on but JAVA_API_URL or JAVA_API_SECRET is missing or invalid; using Mongo`);
    }
    return null;
  }
  const t = Number(process.env.JAVA_API_TIMEOUT_MS);
  return { baseUrl, secret, timeoutMs: Number.isFinite(t) && t > 0 ? t : DEFAULT_TIMEOUT_MS };
}

export function isJavaTopicsEnabled(): boolean {
  return getJavaApiConfig() !== null;
}

export function isJavaNotesEnabled(): boolean {
  return getJavaApiConfig("notes") !== null;
}

export function isJavaDailyPracticeEnabled(): boolean {
  return getJavaApiConfig("dailyPractice") !== null;
}
