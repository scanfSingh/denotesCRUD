import type { TrendPoint } from "@/lib/interview/progress";

/** Average score (out of 10) the last interviews must reach to be job ready. */
export const JOB_READY_THRESHOLD = 8;
/** How many of the most recent completed interviews count. */
export const JOB_READY_WINDOW = 5;
/**
 * Answers a real interview needs to count. Copied onto each session when it
 * starts, so a change applies only to interviews started afterwards.
 */
export const MIN_ANSWERS_FOR_VERDICT = 5;

export interface JobReadyVerdict {
  status: "ready" | "not-ready" | "insufficient";
  /** Up to 5 points, oldest to newest. */
  lastFive: TrendPoint[];
  count: number;
  /** Unrounded mean of lastFive; null when there are none. */
  average: number | null;
  /** Mean floored to 1 decimal, so a not-ready average never reads 8.0. */
  displayAverage: string | null;
  threshold: 8;
  /** Interviews still to complete when insufficient, else 0. */
  needed: number;
  /** Points still missing, rounded up to 0.1; 0 when ready; null when insufficient. */
  gap: number | null;
}

/** Remove float noise (7.9 + 8.1, 0.01 * 10) before comparing or rounding. */
const clean = (n: number) => Math.round(n * 1e6) / 1e6;

/** Practice interviews and those stored as excluded never count; missing fields do. */
export function countsTowardVerdict(s: {
  mode?: "practice" | "real";
  excludedFromVerdict?: boolean;
}): boolean {
  return s.mode !== "practice" && s.excludedFromVerdict !== true;
}

export function computeJobReadyVerdict(trend: TrendPoint[]): JobReadyVerdict {
  const lastFive = trend
    .filter(countsTowardVerdict)
    .filter((p) => Number.isFinite(p.score) && p.score >= 1 && p.score <= 10)
    .map((p, i) => ({ p, i, t: new Date(p.completedAt).getTime() }))
    .sort((a, b) => {
      const at = Number.isFinite(a.t) ? a.t : 0;
      const bt = Number.isFinite(b.t) ? b.t : 0;
      return at - bt || a.i - b.i;
    })
    .map((x) => x.p)
    .slice(-JOB_READY_WINDOW);

  const count = lastFive.length;
  const sum = clean(lastFive.reduce((acc, p) => acc + p.score, 0));
  const average = count === 0 ? null : sum / count;
  const displayAverage = average === null ? null : (Math.floor(clean(average) * 10) / 10).toFixed(1);

  if (count < JOB_READY_WINDOW) {
    return {
      status: "insufficient",
      lastFive,
      count,
      average,
      displayAverage,
      threshold: JOB_READY_THRESHOLD,
      needed: JOB_READY_WINDOW - count,
      gap: null,
    };
  }

  // Compare the sum, not sum / 5, to avoid float surprises.
  const ready = sum >= JOB_READY_THRESHOLD * JOB_READY_WINDOW;
  const gap = ready ? 0 : Math.ceil(clean(clean(JOB_READY_THRESHOLD - (average as number)) * 10)) / 10;
  return {
    status: ready ? "ready" : "not-ready",
    lastFive,
    count,
    average,
    displayAverage,
    threshold: JOB_READY_THRESHOLD,
    needed: 0,
    gap,
  };
}

const scoreList = (v: JobReadyVerdict) => v.lastFive.map((p) => p.score).join(", ");

export function buildVerdictAriaLabel(v: JobReadyVerdict): string {
  if (v.status === "insufficient") {
    const so = v.count === 0 ? "No interviews that count yet." : `Interview scores so far: ${scoreList(v)}.`;
    return `${so} ${formatVerdictSummary(v)}`;
  }
  const verdict = v.status === "ready" ? "job ready" : "not job ready yet";
  return `Last ${JOB_READY_WINDOW} interview scores, oldest to newest: ${scoreList(v)}. Average ${v.displayAverage}. Needed ${v.threshold} to be job ready. Verdict: ${verdict}.`;
}

export function formatVerdictSummary(v: JobReadyVerdict): string {
  if (v.status === "insufficient") {
    return `Complete ${JOB_READY_WINDOW} interviews that count to get your verdict (${v.count} of ${JOB_READY_WINDOW} done).`;
  }
  if (v.status === "ready") {
    return `Average ${v.displayAverage} across your last ${JOB_READY_WINDOW} interviews.`;
  }
  return `Average ${v.displayAverage}, need ${v.threshold.toFixed(1)} (${(v.gap ?? 0).toFixed(1)} to go).`;
}
