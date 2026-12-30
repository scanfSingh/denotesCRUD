import { after } from "next/server";
import type { ObjectId } from "mongodb";
import { logError } from "@/lib/logger";

/** Continues an unfinished deletion after the response. Never throws. */
export function resumeDeletionLater(userId: ObjectId): void {
  try {
    after(async () => {
      const { continueDeletion } = await import("./deletion");
      await continueDeletion(userId);
    });
  } catch {
    logError("lib/account/resume", "Deletion could not be resumed", { userId: String(userId) });
  }
}
