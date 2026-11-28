import type { ObjectId } from "mongodb";

export type CvItemKind = "skill" | "technology" | "project";
export type CvItemStatus = "pending" | "done" | "failed" | "skipped";
export type GenerationStatus = "planned" | "running" | "done" | "partial" | "plan_failed";

export interface CvPlanItem {
  cvKey: string;
  title: string;
  kind: CvItemKind;
  status: CvItemStatus;
  topicId?: string;
}

export interface GenerationDoc {
  status: GenerationStatus;
  resumeHash: string;
  subjectId?: string;
  items: CvPlanItem[];
  lockedAt?: Date;
  updatedAt: Date;
}

export interface JobReadyStateDoc {
  _id: ObjectId; // == userId
  cvPromptDismissedAt?: Date;
  uploads?: { lastAt?: Date; dayKey?: string; dayCount?: number };
  generation?: GenerationDoc;
  /** Tombstones: cvKeys of CV topics the user deleted (max 200). */
  dismissedCvKeys?: string[];
  /** Add interview feedback to CV topic pages. Absent = on. */
  interviewFeedbackAppend?: boolean;
}

/** Client-safe shape. Never contains CV text. */
export interface JobReadyView {
  enabled: boolean;
  aiConfigured: boolean;
  hasCv: boolean;
  fileName?: string;
  updatedAt?: string;
  dismissed: boolean;
  skippedCount: number;
  generation: { status: GenerationStatus; done: number; total: number; failed: number } | null;
  cvSubjectId?: string;
  /** Whether interview feedback is appended to CV topics (default on). */
  feedbackAppend: boolean;
}

/** Safe default: nothing is shown and nothing is claimed. */
export const DISABLED_VIEW: JobReadyView = {
  enabled: false,
  aiConfigured: false,
  hasCv: false,
  dismissed: false,
  skippedCount: 0,
  generation: null,
  feedbackAppend: true,
};
