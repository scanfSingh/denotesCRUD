import { JOB_READY_THRESHOLD } from "@/lib/interview/jobReadyVerdict";

/** Static sample scores for the guest-page figures (no user data). */
export const READY_SAMPLE_SCORES = [7, 7.5, 8, 8.5, 9];
export const NOT_READY_SAMPLE_SCORES = [6, 7, 7.5, 7.5, 8];

export function sampleAverage(scores: number[]): number {
  return scores.reduce((a, b) => a + b, 0) / scores.length;
}

/** "Average 7.2, need 8.0 (0.8 to go)" with the need and gap derived from the threshold. */
export function notReadySummary(): string {
  const avg = sampleAverage(NOT_READY_SAMPLE_SCORES);
  const gap = Math.max(0, JOB_READY_THRESHOLD - avg);
  return `Average ${avg.toFixed(1)}, need ${JOB_READY_THRESHOLD.toFixed(1)} (${gap.toFixed(1)} to go)`;
}
