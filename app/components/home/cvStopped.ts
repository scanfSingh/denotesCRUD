import type { JobReadyView } from "@/lib/jobReady/types";
import type { CvPhase } from "./useCvUpload";

const STALLED_TEXT = "This is taking longer than expected. Try again to carry on from where it stopped.";

export interface CvStopped {
  text: string;
  /** What is already there, or null when nothing has been created yet. */
  saved: string | null;
}

/** Set when topic creation stopped before its end. Shared by the home card and the Profile CV section. */
export function getCvStopped(
  { phase, error, stalled }: { phase: CvPhase; error: string | null; stalled: boolean },
  gen: JobReadyView["generation"]
): CvStopped | null {
  const active = gen?.status === "planned" || gen?.status === "running";
  if (phase !== "idle" || !(stalled || (active && error))) return null;
  return {
    text: error ?? STALLED_TEXT,
    saved: gen && gen.done > 0 && gen.total > 0 ? `${gen.done} of ${gen.total} topics created so far. They are saved.` : null,
  };
}
