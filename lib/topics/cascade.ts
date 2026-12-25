// Pure helpers for deleting a topic together with its whole subtree.
// Mirrored by the Java TopicService.delete; keep the matching rules in step.
import { ObjectId } from "mongodb";

/** Upper bound on one delete; a larger walk means broken data, so abort instead of looping on. */
export const MAX_SUBTREE = 10_000;

const HEX_ID = /^[0-9a-f]{24}$/i;

/**
 * Each id as a string and, when it is a valid ObjectId, as an ObjectId too.
 * `parentTopicId` and `notes.topicId` are stored as strings, but legacy documents may hold ObjectIds.
 */
export function idForms(ids: string[]): (string | ObjectId)[] {
  return [...ids, ...ids.filter((id) => HEX_ID.test(id)).map((id) => new ObjectId(id))];
}

/**
 * Breadth-first walk below `rootId`. `ids` is the root followed by every descendant;
 * the visited set makes parent cycles terminate.
 */
export async function collectSubtree<T extends { _id: unknown }>(
  findChildren: (parentIds: string[]) => Promise<T[]>,
  rootId: string,
  cap: number = MAX_SUBTREE
): Promise<{ ids: string[]; descendants: T[] }> {
  const seen = new Set<string>([rootId]);
  const descendants: T[] = [];
  let frontier = [rootId];
  while (frontier.length > 0) {
    const next: string[] = [];
    for (const child of await findChildren(frontier)) {
      const id = String(child._id);
      if (seen.has(id)) continue;
      seen.add(id);
      if (seen.size > cap) throw new Error("topic subtree too large");
      descendants.push(child);
      next.push(id);
    }
    frontier = next;
  }
  return { ids: Array.from(seen), descendants };
}
