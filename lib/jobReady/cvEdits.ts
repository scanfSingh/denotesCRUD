/**
 * The "was this CV topic edited" rule used by the bulk CV cleanup. No reasons
 * means the topic is as generated; unsure always counts as edited.
 * `scripts/report-cv-kept-topics.js` carries a plain-JS copy (parity tested).
 */
import { normalizeTopicKey } from "@/lib/interview/progress";
import { sha256Hex } from "./cvPlanner";

export type CvEditReason = "description" | "title" | "parent" | "subject" | "links" | "detached" | "saved";

/** The fields of a raw `source:"cv"` topic document that the rule reads. */
export interface CvTopicDoc {
  title?: string;
  description?: string;
  cvKey?: string;
  cvTitleHash?: string;
  cvDescriptionHash?: string;
  cvFeedbackHash?: string;
  parentTopicId?: unknown;
  subjectId?: unknown;
  linkedTopics?: unknown[];
  cvEdited?: boolean;
  createdAt?: Date;
  updatedAt?: Date;
}

/**
 * Whether the whole stored description is as the app last wrote it: as
 * generated, or as generated plus interview feedback. Nothing is stripped, so
 * the user's own text anywhere in it counts as an edit.
 */
export function isCvDescriptionUntouched(
  doc: Pick<CvTopicDoc, "description" | "cvDescriptionHash" | "cvFeedbackHash">
): boolean {
  const hash = sha256Hex(doc.description || "");
  return hash === doc.cvDescriptionHash || hash === doc.cvFeedbackHash;
}

export function cvTopicEditReasons(doc: CvTopicDoc, cvSubjectIds: Set<string>): CvEditReason[] {
  const reasons: CvEditReason[] = [];
  const title = String(doc.title ?? "");
  // Topics generated before `cvTitleHash` existed can only be compared with `cvKey`.
  const legacy = !doc.cvTitleHash;

  if (!isCvDescriptionUntouched(doc)) reasons.push("description");
  const titleChanged = legacy
    ? !doc.cvKey || normalizeTopicKey(title) !== doc.cvKey
    : sha256Hex(title) !== doc.cvTitleHash;
  if (titleChanged) reasons.push("title");
  if (doc.parentTopicId != null && doc.parentTopicId !== "") reasons.push("parent");
  if (!doc.subjectId || !cvSubjectIds.has(String(doc.subjectId))) reasons.push("subject");
  if (doc.linkedTopics && doc.linkedTopics.length > 0) reasons.push("links");
  if (doc.cvEdited === true) reasons.push("detached");
  if (
    legacy &&
    (!doc.createdAt || !doc.updatedAt || new Date(doc.createdAt).getTime() !== new Date(doc.updatedAt).getTime())
  ) {
    reasons.push("saved");
  }
  return reasons;
}
