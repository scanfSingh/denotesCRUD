"use client";

import { useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import type { TopicNode } from "@/lib/topics/tree";
import { FOCUS_RING } from "./styles";

interface TopicTreeProps {
  nodes: TopicNode[];
  expanded: Set<string>;
  onToggle: (id: string) => void;
  selectedId: string | null;
  onSelect: (id: string) => void;
  /** Adds a labelled checkbox per row (Edit mode). */
  selectable?: boolean;
  checkedIds?: Set<string>;
  onCheck?: (id: string) => void;
  highlightedId?: string | null;
  ariaLabel?: string;
}

interface FlatItem {
  node: TopicNode;
  parentId: string | null;
}

function flatten(nodes: TopicNode[], expanded: Set<string>, parentId: string | null = null): FlatItem[] {
  return nodes.flatMap((node) => [
    { node, parentId },
    ...(node.children?.length && expanded.has(node._id!) ? flatten(node.children, expanded, node._id!) : []),
  ]);
}

export default function TopicTree({
  nodes,
  expanded,
  onToggle,
  selectedId,
  onSelect,
  selectable = false,
  checkedIds,
  onCheck,
  highlightedId = null,
  ariaLabel = "Topics",
}: TopicTreeProps) {
  const itemRefs = useRef<Map<string, HTMLLIElement>>(new Map());
  const [focusedId, setFocusedId] = useState<string | null>(null);

  const visible = flatten(nodes, expanded);
  const visibleIds = visible.map((v) => v.node._id!);
  // Roving tabindex: exactly one treeitem is in the tab order.
  const tabStopId =
    (focusedId && visibleIds.includes(focusedId) && focusedId) ||
    (selectedId && visibleIds.includes(selectedId) && selectedId) ||
    visibleIds[0] ||
    null;

  const focusItem = (id: string | undefined) => {
    if (!id) return;
    setFocusedId(id);
    itemRefs.current.get(id)?.focus();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLLIElement>, item: FlatItem) => {
    if (e.target !== e.currentTarget) return; // keys inside the checkbox/toggle keep their own meaning
    const id = item.node._id!;
    const index = visibleIds.indexOf(id);
    const hasChildren = !!item.node.children?.length;
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        focusItem(visibleIds[index + 1]);
        break;
      case "ArrowUp":
        e.preventDefault();
        focusItem(visibleIds[index - 1]);
        break;
      case "ArrowRight":
        e.preventDefault();
        if (hasChildren && !expanded.has(id)) onToggle(id);
        else if (hasChildren) focusItem(item.node.children![0]._id);
        break;
      case "ArrowLeft":
        e.preventDefault();
        if (hasChildren && expanded.has(id)) onToggle(id);
        else if (item.parentId) focusItem(item.parentId);
        break;
      case "Home":
        e.preventDefault();
        focusItem(visibleIds[0]);
        break;
      case "End":
        e.preventDefault();
        focusItem(visibleIds[visibleIds.length - 1]);
        break;
      case "Enter":
      case " ":
        e.preventDefault();
        onSelect(id);
        break;
    }
  };

  const renderNode = (node: TopicNode, level: number) => {
    const id = node._id!;
    const children = node.children ?? [];
    const hasChildren = children.length > 0;
    const isExpanded = expanded.has(id);
    const isSelected = selectedId === id;
    const isHighlighted = highlightedId === id;
    const linkCount = node.linkedTopics?.length ?? 0;
    const item = visible.find((v) => v.node._id === id);

    return (
      <li
        key={id}
        ref={(el) => {
          if (el) itemRefs.current.set(id, el);
          else itemRefs.current.delete(id);
        }}
        role="treeitem"
        aria-expanded={hasChildren ? isExpanded : undefined}
        aria-selected={isSelected}
        aria-level={level + 1}
        data-topic-id={id}
        tabIndex={tabStopId === id ? 0 : -1}
        onFocus={(e) => {
          if (e.target === e.currentTarget) setFocusedId(id);
        }}
        onKeyDown={(e) => item && onKeyDown(e, item)}
        onClick={(e: MouseEvent<HTMLLIElement>) => {
          // Clicks inside a nested treeitem belong to that item.
          if ((e.target as HTMLElement).closest('[role="treeitem"]') !== e.currentTarget) return;
          setFocusedId(id);
          onSelect(id);
        }}
        className="list-none focus-visible:outline-none [&:focus-visible>div]:ring-2 [&:focus-visible>div]:ring-indigo-500"
      >
        <div
          className={`flex min-h-11 md:min-h-9 cursor-pointer items-center gap-1.5 rounded-lg pr-2 text-sm transition-colors ${
            isHighlighted ? "ring-2 ring-indigo-500 " : ""
          }${
            isSelected
              ? "bg-indigo-50 dark:bg-indigo-900/30 font-semibold text-indigo-800 dark:text-indigo-200"
              : "text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-700"
          }`}
          style={{ paddingLeft: `${level * 16 + 4}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              tabIndex={-1}
              aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.title}`}
              onClick={(e) => {
                e.stopPropagation();
                onToggle(id);
              }}
              className={`flex h-7 w-7 shrink-0 items-center justify-center rounded text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600 ${FOCUS_RING}`}
            >
              <svg
                aria-hidden="true"
                className={`h-3 w-3 transition-transform ${isExpanded ? "rotate-90" : ""}`}
                fill="currentColor"
                viewBox="0 0 20 20"
              >
                <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
              </svg>
            </button>
          ) : (
            <span aria-hidden="true" className="flex h-7 w-7 shrink-0 items-center justify-center">
              <span className="h-1.5 w-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />
            </span>
          )}

          {selectable && (
            <label
              className="flex min-h-11 min-w-8 shrink-0 cursor-pointer items-center justify-center md:min-h-0"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                type="checkbox"
                aria-label={`Select ${node.title}`}
                checked={checkedIds?.has(id) ?? false}
                onChange={() => onCheck?.(id)}
                onClick={(e) => e.stopPropagation()}
                className={`h-4 w-4 cursor-pointer rounded accent-indigo-600 ${FOCUS_RING}`}
              />
            </label>
          )}

          <span className="min-w-0 flex-1 truncate">{node.title}</span>

          {linkCount > 0 && (
            <span className="flex shrink-0 items-center text-gray-500 dark:text-gray-400">
              <svg aria-hidden="true" className="h-3.5 w-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
              </svg>
              <span className="sr-only">{linkCount} linked</span>
            </span>
          )}
          {hasChildren && (
            <span className="shrink-0 text-xs text-gray-600 dark:text-gray-400">
              <span className="sr-only">Sub-topics: </span>
              {children.length}
            </span>
          )}
        </div>
        {hasChildren && isExpanded && (
          <ul role="group" className="m-0 list-none p-0">
            {children.map((child) => renderNode(child, level + 1))}
          </ul>
        )}
      </li>
    );
  };

  return (
    <ul role="tree" aria-label={ariaLabel} className="m-0 flex list-none flex-col gap-px p-0">
      {nodes.map((node) => renderNode(node, 0))}
    </ul>
  );
}
