"use client";

import { useState, useEffect, useRef, useMemo, type ReactElement } from "react";
import type { Topic } from "@/app/actions";
import { buildTree, getDescendantIds, type TopicNode } from "@/lib/topics/tree";
import { FOCUS_RING } from "./styles";

interface ParentTopicSelectorProps {
  topics: Topic[];
  selectedId: string;
  onChange: (id: string) => void;
  /** The topic being edited: it and everything below it cannot be chosen as a parent. */
  excludeId?: string;
  /** Id for the trigger button so an external <label htmlFor> can name it. */
  id?: string;
  labelId?: string;
  /** Smaller trigger for the inline meta row (styling only). */
  compact?: boolean;
}

export default function ParentTopicSelector({ topics, selectedId, onChange, excludeId, id, labelId, compact = false }: ParentTopicSelectorProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const dropdownRef = useRef<HTMLDivElement>(null);
  const valueId = `${id ?? "parent-topic"}-value`;

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const filterTree = (nodes: TopicNode[], query: string): TopicNode[] => {
    if (!query) return nodes;
    const filtered: TopicNode[] = [];
    nodes.forEach((node) => {
      const matchesSearch = node.title.toLowerCase().includes(query.toLowerCase());
      const filteredChildren = node.children ? filterTree(node.children, query) : [];
      if (matchesSearch || filteredChildren.length > 0) {
        filtered.push({ ...node, children: filteredChildren.length > 0 ? filteredChildren : node.children });
      }
    });
    return filtered;
  };

  const toggleExpand = (nodeId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const next = new Set(expandedNodes);
    if (next.has(nodeId)) next.delete(nodeId);
    else next.add(nodeId);
    setExpandedNodes(next);
  };

  const handleSelect = (nodeId: string) => {
    onChange(nodeId);
    setIsOpen(false);
    setSearchQuery("");
  };

  const selectedTopic = topics.find((t) => t._id === selectedId);
  const excluded = useMemo(() => {
    if (!excludeId) return new Set<string>();
    const set = getDescendantIds(excludeId, topics);
    set.add(excludeId);
    return set;
  }, [excludeId, topics]);
  const topicTree = buildTree(topics.filter((t) => !excluded.has(t._id!)));
  const filteredTree = filterTree(topicTree, searchQuery);

  const getTopicPath = (topicId: string): string[] => {
    const path: string[] = [];
    let current = topics.find((t) => t._id === topicId);
    const seen = new Set<string>();
    while (current && !seen.has(current._id!)) {
      seen.add(current._id!);
      path.unshift(current.title);
      current = topics.find((t) => t._id === current?.parentTopicId);
    }
    return path;
  };

  const renderTreeNode = (node: TopicNode, level: number = 0): ReactElement => {
    const hasChildren = node.children && node.children.length > 0;
    const isExpanded = expandedNodes.has(node._id!) || searchQuery.length > 0;
    const isSelected = node._id === selectedId;

    return (
      <div key={node._id}>
        <div
          className={`flex items-center gap-1 pr-3 transition-colors ${
            isSelected
              ? "bg-indigo-50 dark:bg-indigo-900/30 text-indigo-700 dark:text-indigo-300"
              : "text-gray-800 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700"
          }`}
          style={{ paddingLeft: `${level * 20 + 12}px` }}
        >
          {hasChildren ? (
            <button
              type="button"
              aria-label={`${isExpanded ? "Collapse" : "Expand"} ${node.title}`}
              onClick={(e) => toggleExpand(node._id!, e)}
              className={`flex h-7 w-7 items-center justify-center rounded text-gray-500 dark:text-gray-400 hover:bg-gray-200 dark:hover:bg-gray-600 ${FOCUS_RING}`}
            >
              <svg aria-hidden="true" className={`h-3 w-3 transition-transform duration-200 ${isExpanded ? "rotate-90" : ""}`} fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M7.293 14.707a1 1 0 010-1.414L10.586 10 7.293 6.707a1 1 0 011.414-1.414l4 4a1 1 0 010 1.414l-4 4a1 1 0 01-1.414 0z" clipRule="evenodd" />
              </svg>
            </button>
          ) : (
            <span aria-hidden="true" className="flex h-7 w-7 items-center justify-center">
              <span className="h-1.5 w-1.5 rounded-full bg-gray-300 dark:bg-gray-600" />
            </span>
          )}
          <button
            type="button"
            onClick={() => handleSelect(node._id!)}
            className={`flex min-h-11 md:min-h-9 flex-1 items-center gap-2 truncate text-left text-sm font-medium ${FOCUS_RING}`}
          >
            <span className="truncate">{node.title}</span>
            {isSelected && (
              <svg aria-hidden="true" className="h-4 w-4 shrink-0 text-indigo-600 dark:text-indigo-400" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
              </svg>
            )}
          </button>
        </div>
        {hasChildren && isExpanded && (
          <div className="ml-6 border-l border-gray-200 dark:border-gray-700">
            {node.children!.map((child) => renderTreeNode(child, level + 1))}
          </div>
        )}
      </div>
    );
  };

  const path = selectedId ? getTopicPath(selectedId) : [];

  return (
    <div ref={dropdownRef} className="relative">
      <button
        type="button"
        id={id}
        aria-haspopup="true"
        aria-expanded={isOpen}
        aria-labelledby={labelId ? `${labelId} ${valueId}` : undefined}
        onClick={() => setIsOpen(!isOpen)}
        className={`flex min-h-11 w-full items-center justify-between gap-2 rounded-lg border bg-white dark:bg-gray-900 px-3 text-left text-sm ${compact ? "md:min-h-8 md:py-0.5" : "md:min-h-9 py-1.5"} ${FOCUS_RING} ${
          isOpen
            ? "border-indigo-500"
            : "border-gray-300 dark:border-gray-600 hover:border-gray-400 dark:hover:border-gray-500"
        }`}
      >
        <span id={valueId} className="min-w-0">
          {selectedId ? (
            <>
              <span className="block truncate font-medium text-gray-900 dark:text-white">{selectedTopic?.title}</span>
              {path.length > 1 && (
                <span className="block truncate text-xs text-gray-600 dark:text-gray-400">{path.slice(0, -1).join(" → ")}</span>
              )}
            </>
          ) : (
            <span className="text-gray-600 dark:text-gray-400">No parent (Root Topic)</span>
          )}
        </span>
        <svg aria-hidden="true" className={`h-4 w-4 shrink-0 text-gray-500 dark:text-gray-400 transition-transform duration-200 ${isOpen ? "rotate-180" : ""}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>

      {isOpen && (
        <div className="absolute z-50 mt-1 w-full min-w-64 overflow-hidden rounded-xl border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 shadow-xl">
          <div className="border-b border-gray-200 dark:border-gray-700 p-2">
            <input
              type="text"
              aria-label="Search parent topics"
              placeholder="Search topics..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className={`w-full min-h-11 md:min-h-9 rounded-lg border border-gray-300 dark:border-gray-600 bg-gray-50 dark:bg-gray-900 px-3 text-sm text-gray-900 dark:text-white ${FOCUS_RING}`}
              autoFocus
            />
          </div>
          <div className="max-h-72 overflow-y-auto">
            <button
              type="button"
              onClick={() => handleSelect("")}
              className={`flex min-h-11 md:min-h-9 w-full items-center justify-between border-b border-gray-100 dark:border-gray-700 px-3 text-left text-sm ${FOCUS_RING} ${
                selectedId === "" ? "bg-indigo-50 dark:bg-indigo-900/30" : "hover:bg-gray-50 dark:hover:bg-gray-700"
              }`}
            >
              <span>
                <span className="block font-medium text-gray-900 dark:text-white">No Parent</span>
                <span className="block text-xs text-gray-600 dark:text-gray-400">Create as a root topic</span>
              </span>
              {selectedId === "" && (
                <svg aria-hidden="true" className="h-4 w-4 text-indigo-600 dark:text-indigo-400" fill="currentColor" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z" clipRule="evenodd" />
                </svg>
              )}
            </button>
            {filteredTree.length > 0 ? (
              <div className="py-1">{filteredTree.map((node) => renderTreeNode(node))}</div>
            ) : searchQuery ? (
              <p className="py-6 text-center text-sm text-gray-600 dark:text-gray-400">No topics found</p>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}
