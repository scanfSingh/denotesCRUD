// Rules for a topic's parent. Mirrored by the Java TopicService; keep the messages and matching in step.
import { collectSubtree } from "@/lib/topics/cascade";

export const SELF_PARENT_ERROR = "A topic cannot be its own parent";
export const SUBTREE_PARENT_ERROR = "A topic cannot be moved under one of its subtopics";

const HEX_ID = /^[0-9a-f]{24}$/i;

/** Trimmed; lowercased when it is a 24-hex id, matching the `_id` strings used by the tree. */
export function normalizeParentId(raw: string): string {
  const trimmed = raw.trim();
  return HEX_ID.test(trimmed) ? trimmed.toLowerCase() : trimmed;
}

/** `stored` may be a string, an ObjectId or absent. */
export function isSameParent(submitted: string, stored: unknown): boolean {
  return normalizeParentId(submitted) === normalizeParentId(String(stored ?? ""));
}

export function isSelfParent(topicId: string, parent: string): boolean {
  const normalized = normalizeParentId(parent);
  return normalized !== "" && normalized === topicId.toLowerCase();
}

/** Whether `parent` is `topicId` or one of its descendants. */
export async function isInSubtree<T extends { _id: unknown }>(
  findChildren: (parentIds: string[]) => Promise<T[]>,
  topicId: string,
  parent: string
): Promise<boolean> {
  // The walk compares strings, so the root id has to be in the stored (lowercase) form.
  const { ids } = await collectSubtree(findChildren, topicId.toLowerCase());
  return ids.includes(normalizeParentId(parent));
}
