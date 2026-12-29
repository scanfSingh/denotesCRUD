import type { CompletedSessionScore } from "@/lib/interview/store";
import { computeJobReadyVerdict, countsTowardVerdict } from "@/lib/interview/jobReadyVerdict";
import type { TrendPoint } from "@/lib/interview/progress";
import { looksLikeEmail } from "@/lib/privacy/publicUser";
import type { NameFormat, ReportCardSkill, ReportCardSnapshot, ShareInput, SkillLevel } from "./types";

export const FALLBACK_NAME = "Job-ready candidate";
export const MAX_NAME = 80;
export const MAX_SKILLS = 6;

// eslint-disable-next-line no-control-regex
const CONTROL_RE = /[\u0000-\u001f\u007f-\u009f]/g;

/** True when a word of the name is in the form of an email address. */
export function hasAddress(name: string): boolean {
  return name.split(/\s+/).some(looksLikeEmail);
}

export function formatDisplayName(name: string | null | undefined, format: NameFormat): string {
  const clean = String(name ?? "").replace(CONTROL_RE, " ").replace(/\s+/g, " ").trim();
  if (!clean) return FALLBACK_NAME;
  const parts = clean.split(" ");
  let out = clean;
  if (format === "first") out = parts[0];
  else if (format === "first-last-initial" && parts.length > 1) {
    out = `${parts[0]} ${Array.from(parts[parts.length - 1])[0].toUpperCase()}.`;
  }
  if (hasAddress(out)) return FALLBACK_NAME;
  return out.slice(0, MAX_NAME);
}

export function skillLevel(score: number): SkillLevel | null {
  if (score >= 9) return "Expert";
  if (score >= 8) return "Strong";
  if (score >= 7) return "Good";
  return null;
}

/** Covered CV topics only; sorted by score desc then title; max 6. */
export function buildSkills(topics: { title: string; average: number | null }[]): ReportCardSkill[] {
  const out: ReportCardSkill[] = [];
  for (const t of topics) {
    if (t.average === null || !Number.isFinite(t.average)) continue;
    const level = skillLevel(t.average);
    if (!level) continue;
    out.push({ topic: t.title, level, score: Math.round(t.average * 10) / 10 });
  }
  return out.sort((a, b) => b.score - a.score || a.topic.localeCompare(b.topic)).slice(0, MAX_SKILLS);
}

/** Five points, each strictly greater than the previous (oldest to newest). */
export function isImproving(scores: number[]): boolean {
  if (scores.length !== 5) return false;
  return scores.every((s, i) => i === 0 || s > scores[i - 1]);
}

export interface BuildSnapshotInput {
  userName: string | null | undefined;
  sessions: CompletedSessionScore[];
  skillTopics: { title: string; average: number | null }[];
  questionsCount: number;
  input: ShareInput;
  now?: Date;
}

/** Pure. Returns null unless the verdict is "ready". Never includes answers, email or ids. */
export function buildSnapshot(args: BuildSnapshotInput): ReportCardSnapshot | null {
  // Practice and excluded sessions never count towards the verdict, the card or its counts.
  const realSessions = args.sessions.filter(countsTowardVerdict);
  const trend: TrendPoint[] = realSessions.map((s) => ({
    sessionId: s.id,
    role: s.role,
    difficulty: s.difficulty,
    score: s.score,
    completedAt: new Date(s.completedAt).toISOString(),
  }));
  const verdict = computeJobReadyVerdict(trend);
  if (verdict.status !== "ready" || !verdict.displayAverage) return null;

  const latest = verdict.lastFive[verdict.lastFive.length - 1];
  const note = args.input.openToWork ? args.input.location.slice(0, 80) : "";
  return {
    displayName: formatDisplayName(args.userName, args.input.nameFormat),
    nameFormat: args.input.nameFormat,
    role: String(latest.role ?? "").slice(0, 120),
    difficulty: String(latest.difficulty ?? "").slice(0, 40),
    displayAverage: verdict.displayAverage,
    scores: verdict.lastFive.map((p) => ({ score: p.score, completedAt: p.completedAt })),
    skills: buildSkills(args.skillTopics),
    interviewsCount: realSessions.length,
    questionsCount: Math.max(0, Math.floor(args.questionsCount)),
    improving: isImproving(verdict.lastFive.map((p) => p.score)),
    openToWork: args.input.openToWork,
    ...(note ? { openToWorkNote: note } : {}),
    ...(args.input.linkedinUrl ? { linkedinUrl: args.input.linkedinUrl } : {}),
    verifiedAt: args.now ?? new Date(),
  };
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** Fixed "d MMM yyyy" in UTC, so server and client agree. */
export function formatCardDate(value: Date | string): string {
  const d = new Date(value);
  if (!Number.isFinite(d.getTime())) return "";
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}`;
}
