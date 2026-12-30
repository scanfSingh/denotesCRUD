import client from "@/lib/mongodb";
import { logWarn } from "@/lib/logger";

/** How long one result is shared, from the start of its check. */
export const HEALTH_TTL_MS = 30_000;
/** A check without an answer by then counts as failed. */
export const HEALTH_TIMEOUT_MS = 7_000;

let latest: { startedAt: number; result: Promise<boolean> } | null = null;

async function ping(signal: AbortSignal): Promise<void> {
  const mongoClient = await client.connect();
  await mongoClient.db().command({ ping: 1 }, { signal });
}

/** Never rejects. At the time limit the ping is stopped, which frees its connection. */
async function check(): Promise<boolean> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        reject(new Error("Database check timed out"));
        controller.abort();
      }, HEALTH_TIMEOUT_MS);
    });
    await Promise.race([ping(controller.signal), timeout]);
    return true;
  } catch (error) {
    logWarn("health", error, { operation: "ping" });
    return false;
  } finally {
    clearTimeout(timer);
  }
}

/** Whether the app can reach its database. All callers share one check per 30 seconds and server instance. */
export function isDatabaseUp(): Promise<boolean> {
  const now = Date.now();
  if (!latest || now - latest.startedAt >= HEALTH_TTL_MS) {
    latest = { startedAt: now, result: check() };
  }
  return latest.result;
}
