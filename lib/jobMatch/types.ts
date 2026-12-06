/** Limits shared by the extractor, the store and the UI. */
export const JD_MIN = 200;
export const JD_MAX = 8000;
export const MAX_ROLE = 80;
export const MAX_LEVEL = 40;
export const MAX_SKILLS = 20;
export const MAX_SKILL = 60;
export const MAX_PLAN = 5;
export const MAX_PLAN_STEP = 200;
export const MAX_GAP_TOPICS = 10;

/** What the model extracts from a job description (sanitised). */
export interface ExtractedJd {
  role: string;
  level: string;
  requiredSkills: string[];
  plan: string[];
}

export interface MatchedSkill {
  skill: string;
  source: "cv" | "topic";
}

export interface GapSkill {
  skill: string;
  reason: "missing" | "weak";
  averageScore?: number;
}

/** The only thing stored per user: no job description text, no CV text. */
export interface JobMatchSummary {
  role: string;
  level: string;
  requiredSkills: string[];
  matched: MatchedSkill[];
  gaps: GapSkill[];
  plan: string[];
  createdAt: string;
}

export type JobMatchResult =
  | { success: true; result: JobMatchSummary }
  | { success: false; error: string; code?: string };
