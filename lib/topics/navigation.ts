import type { TopicNode } from "./tree";

/** Ids in depth-first order, regardless of which nodes are expanded. */
export function flattenTreeIds(nodes: TopicNode[]): string[] {
  return nodes.flatMap((node) => [node._id!, ...(node.children?.length ? flattenTreeIds(node.children) : [])]);
}

/** Neighbours of `currentId` in `orderedIds`; both null when the id is null or not in the list. */
export function getAdjacentIds(
  orderedIds: string[],
  currentId: string | null
): { prev: string | null; next: string | null } {
  const index = currentId ? orderedIds.indexOf(currentId) : -1;
  if (index === -1) return { prev: null, next: null };
  return {
    prev: index > 0 ? orderedIds[index - 1] : null,
    next: index < orderedIds.length - 1 ? orderedIds[index + 1] : null,
  };
}
