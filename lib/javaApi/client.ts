// Server-only HTTP client for the Java API. Never logs the secret, token or request bodies.
import { getJavaApiConfig, type JavaSlice } from "./config";
import { signServiceToken } from "./token";

/** Nothing was sent (config invalid, signing failed). Safe to fall back to Mongo, even for writes. */
export class JavaApiNotSent extends Error {}
/** Timeout, network error or 5xx. For writes the outcome is ambiguous. */
export class JavaApiUnavailable extends Error {}
/** Definite non-2xx answer (4xx). */
export class JavaApiHttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

export interface JavaFetchOptions {
  method: "GET" | "POST" | "PUT" | "DELETE";
  path: string;
  userId: string;
  body?: unknown;
  slice?: JavaSlice;
}

export async function javaFetch<T = unknown>(opts: JavaFetchOptions): Promise<T | null> {
  const cfg = getJavaApiConfig(opts.slice ?? "topics");
  if (!cfg) throw new JavaApiNotSent("java api disabled");
  let token: string;
  try {
    token = signServiceToken(opts.userId, cfg.secret);
  } catch {
    throw new JavaApiNotSent("token signing failed");
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${cfg.baseUrl}${opts.path}`, {
      method: opts.method,
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: "application/json",
        ...(opts.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
      signal: controller.signal,
      cache: "no-store",
    });
  } catch {
    throw new JavaApiUnavailable("java api unreachable or timed out");
  } finally {
    clearTimeout(timer);
  }

  if (res.status >= 500) throw new JavaApiUnavailable(`java api status ${res.status}`);
  if (!res.ok) {
    let message = `status ${res.status}`;
    try {
      const j = await res.json();
      if (j && typeof j.error === "string") message = j.error;
    } catch {
      /* no body */
    }
    // 401/403 mean a misconfigured secret: treat as unavailable so reads fall back.
    if (res.status === 401 || res.status === 403) throw new JavaApiUnavailable(`java api status ${res.status}`);
    throw new JavaApiHttpError(res.status, message);
  }
  if (res.status === 204) return null;
  try {
    return (await res.json()) as T;
  } catch {
    throw new JavaApiUnavailable("java api returned invalid JSON");
  }
}
