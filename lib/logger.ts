/**
 * Server-side structured logger. Emits one JSON line per event to
 * stdout/stderr (Vercel runtime logs). Dependency-free and never throws.
 *
 * Do not import from client components. Pass only IDs, counts, lengths,
 * status codes and provider names as context, never user content.
 */

type Level = "debug" | "info" | "warn" | "error";
type LogLevelSetting = Level | "silent";

const LEVEL_RANK: Record<LogLevelSetting, number> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
  silent: 100,
};

const REDACTED = "[REDACTED]";
const MAX_STRING = 500;
const MAX_STACK = 2000;
const MAX_DEPTH = 5;

const SENSITIVE_KEY =
  /password|passwd|secret|token|api[-_]?key|authorization|cookie|session|credential|bearer|^(body|content|text|transcription|transcript|message|prompt|resume|html|note|notes|summary|answer|email)$/i;

const SCRUB_PATTERNS: Array<[RegExp, string]> = [
  [/Bearer\s+[A-Za-z0-9._~+\/=-]+/gi, "Bearer [REDACTED]"],
  [/\bsk-[A-Za-z0-9_-]{8,}/g, "[REDACTED]"],
  [/\bgsk_[A-Za-z0-9_-]{8,}/g, "[REDACTED]"],
  [/\bAIza[A-Za-z0-9_-]{10,}/g, "[REDACTED]"],
  [/(mongodb(?:\+srv)?:\/\/)[^\s@\/]+@/gi, "$1[REDACTED]@"],
  [
    /\b(password|passwd|token|key|api[-_]?key|secret)=[^\s&"']+/gi,
    "$1=[REDACTED]",
  ],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[REDACTED_EMAIL]"],
];

function truncate(value: string, max: number): string {
  return value.length > max ? `${value.slice(0, max)}...[truncated]` : value;
}

export function scrubString(value: string, max: number = MAX_STRING): string {
  let out = String(value);
  for (const [pattern, replacement] of SCRUB_PATTERNS) {
    out = out.replace(pattern, replacement);
  }
  return truncate(out, max);
}

export function redact(value: unknown, depth = 0, seen = new WeakSet<object>()): unknown {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return scrubString(value);
  if (typeof value === "number" || typeof value === "boolean") return value;
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "function" || typeof value === "symbol") return undefined;
  if (typeof value !== "object") return String(value);

  if (seen.has(value)) return "[Circular]";
  if (depth >= MAX_DEPTH) return "[MaxDepth]";
  seen.add(value);

  if (value instanceof Date) return value.toISOString();
  if (value instanceof Error) return normalizeError(value);

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((v) => redact(v, depth + 1, seen));
  }

  const out: Record<string, unknown> = {};
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (SENSITIVE_KEY.test(key)) {
      out[key] = REDACTED;
      continue;
    }
    try {
      out[key] = redact((value as Record<string, unknown>)[key], depth + 1, seen);
    } catch {
      out[key] = "[Unreadable]";
    }
  }
  return out;
}

export interface NormalizedError {
  name: string;
  message: string;
  stack?: string;
}

function normalizeError(err: unknown): NormalizedError {
  try {
    if (err instanceof Error) {
      return {
        name: err.name,
        message: scrubString(err.message),
        stack: err.stack ? scrubString(err.stack, MAX_STACK) : undefined,
      };
    }
    if (typeof err === "string") return { name: "NonError", message: scrubString(err) };
    if (err === null || err === undefined) {
      return { name: "NonError", message: String(err) };
    }
    if (typeof err === "object") {
      const msg = (err as { message?: unknown }).message;
      if (typeof msg === "string") return { name: "NonError", message: scrubString(msg) };
      return { name: "NonError", message: scrubString(JSON.stringify(redact(err))) };
    }
    return { name: "NonError", message: scrubString(String(err)) };
  } catch {
    return { name: "NonError", message: "Unserializable error" };
  }
}

function currentLevel(): number {
  const raw = (process.env.LOG_LEVEL || "").toLowerCase().trim();
  return raw in LEVEL_RANK ? LEVEL_RANK[raw as LogLevelSetting] : LEVEL_RANK.info;
}

export interface LogContext {
  status?: number;
  [key: string]: unknown;
}

function emit(
  level: Level,
  scope: string,
  message: string,
  err?: unknown,
  hasError = false,
  context?: LogContext
): void {
  try {
    if (LEVEL_RANK[level] < currentLevel()) return;

    const { status, ...rest } = context || {};
    const entry: Record<string, unknown> = {
      level,
      timestamp: new Date().toISOString(),
      scope: scrubString(String(scope)),
      message: scrubString(String(message)),
    };
    if (typeof status === "number") entry.status = status;
    if (hasError) entry.error = normalizeError(err);
    if (Object.keys(rest).length > 0) entry.context = redact(rest);

    const line = JSON.stringify(entry);
    if (level === "error") console.error(line);
    else if (level === "warn") console.warn(line);
    else console.log(line);
  } catch {
    // Logging must never break the caller.
  }
}

export const logger = {
  error(scope: string, message: string, context?: LogContext, err?: unknown) {
    emit("error", scope, message, err, err !== undefined, context);
  },
  warn(scope: string, message: string, context?: LogContext, err?: unknown) {
    emit("warn", scope, message, err, err !== undefined, context);
  },
  info(scope: string, message: string, context?: LogContext) {
    emit("info", scope, message, undefined, false, context);
  },
};

/** Log a caught error at error level. */
export function logError(scope: string, err: unknown, context?: LogContext): void {
  let message = "Unknown error";
  try {
    message = err instanceof Error ? err.message : typeof err === "string" ? err : "Non-Error thrown";
  } catch {
    // ignore
  }
  emit("error", scope, message, err, true, context);
}

/** Log a caught error at warn level (handled fallbacks). */
export function logWarn(scope: string, err: unknown, context?: LogContext): void {
  let message = "Unknown error";
  try {
    message = err instanceof Error ? err.message : typeof err === "string" ? err : "Non-Error thrown";
  } catch {
    // ignore
  }
  emit("warn", scope, message, err, true, context);
}
