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
let warned = false;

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

/** Returns the config when the topics switch is on and fully valid, else null. */
export function getJavaApiConfig(): JavaApiConfig | null {
  if (process.env.JAVA_API_TOPICS !== "true") return null;
  const baseUrl = validUrl(process.env.JAVA_API_URL ?? "");
  const secret = process.env.JAVA_API_SECRET ?? "";
  if (!baseUrl || Buffer.byteLength(secret) < MIN_SECRET_BYTES) {
    if (!warned) {
      warned = true;
      logger.warn("javaApi/config", "JAVA_API_TOPICS is on but JAVA_API_URL or JAVA_API_SECRET is missing or invalid; using Mongo");
    }
    return null;
  }
  const t = Number(process.env.JAVA_API_TIMEOUT_MS);
  return { baseUrl, secret, timeoutMs: Number.isFinite(t) && t > 0 ? t : DEFAULT_TIMEOUT_MS };
}

export function isJavaTopicsEnabled(): boolean {
  return getJavaApiConfig() !== null;
}
