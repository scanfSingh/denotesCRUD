import type { ObjectId } from "mongodb";

export type NameFormat = "full" | "first-last-initial" | "first";
export type SkillLevel = "Expert" | "Strong" | "Good";

export interface ReportCardScore {
  score: number;
  /** ISO timestamp. */
  completedAt: string;
}

export interface ReportCardSkill {
  topic: string;
  level: SkillLevel;
  score: number;
}

export interface ShareInput {
  nameFormat: NameFormat;
  openToWork: boolean;
  /** Free text note shown with "Open to work"; max 80 chars. */
  location: string;
  linkedinUrl: string;
  /** The owner confirmed that saving may change the link. */
  acceptLinkChange?: boolean;
}

/** The share-time snapshot fields (no identifiers). */
export interface ReportCardSnapshot {
  displayName: string;
  nameFormat: NameFormat;
  role: string;
  difficulty: string;
  displayAverage: string;
  scores: ReportCardScore[];
  skills: ReportCardSkill[];
  interviewsCount: number;
  questionsCount: number;
  improving: boolean;
  openToWork: boolean;
  openToWorkNote?: string;
  linkedinUrl?: string;
  verifiedAt: Date;
}

/** Stored document. `userId` never leaves the server. */
export interface ReportCardDoc extends ReportCardSnapshot {
  _id?: ObjectId;
  userId: ObjectId;
  slug: string;
  /** Name format the slug was built from. Missing on older cards, read as "full". */
  slugNameFormat?: NameFormat;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
}

/** Public projection: no `_id`, no `userId`. */
export interface PublicReportCard extends ReportCardSnapshot {
  slug: string;
  updatedAt: Date;
}

/** Owner only, server side. */
export interface MyReportCard extends PublicReportCard {
  active: boolean;
  slugNameFormat?: NameFormat;
}

/** What the signed-in owner can read back (still no userId). */
export interface MyReportCardSettings {
  nameFormat: NameFormat;
  openToWork: boolean;
  location: string;
  linkedinUrl: string;
}
