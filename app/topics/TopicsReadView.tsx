"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import { getTopics, getSubjects, type Topic, type Subject } from "../actions";
import { buildTree, countBySubject, filterTopics, getTopicSubject } from "@/lib/topics/tree";
import { computeTopicStats } from "@/lib/topics/stats";
import { sortTopics, type SortKey } from "@/lib/topics/sort";
import TopicsHeader from "./components/TopicsHeader";
import SubjectRail from "./components/SubjectRail";
import TopicTree from "./components/TopicTree";
import CardGrid from "./components/CardGrid";
import ReadToolbar, { type ReadLayout } from "./components/ReadToolbar";
import ReadingPane from "./components/ReadingPane";
import { CARD, FOCUS_RING } from "./components/styles";

export interface TopicsReadViewProps {
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  activeSubjectFilter: string | null; // null = all, "unassigned" = no subject, or subjectId
  onActiveSubjectFilterChange: (value: string | null) => void;
  selectedTopicId: string | null;
  onSelectedTopicIdChange: (id: string | null) => void;
  /** Switch the workspace to Edit mode with this topic selected. */
  onRequestEdit: (topicId: string) => void;
  /** Read/Edit toggle rendered by the workspace, shown in the header. */
  modeToggle?: ReactNode;
}

export default function TopicsReadView({
  searchQuery,
  onSearchQueryChange: setSearchQuery,
  activeSubjectFilter,
  onActiveSubjectFilterChange: setActiveSubjectFilter,
  selectedTopicId,
  onSelectedTopicIdChange,
  onRequestEdit,
  modeToggle,
}: TopicsReadViewProps) {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [highlightedTopic, setHighlightedTopic] = useState<string | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);
  const [layout, setLayout] = useState<ReadLayout>("grid");
  const [sort, setSort] = useState<SortKey>("title");
  const [ready, setReady] = useState(false);
  const [pendingScrollId, setPendingScrollId] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    loadData();
    return () => {
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    };
  }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const [fetchedTopics, fetchedSubjects] = await Promise.all([getTopics(), getSubjects()]);
      setTopics(fetchedTopics);
      setSubjects(fetchedSubjects);
      setExpandedNodes(new Set(fetchedTopics.map((t) => t._id!)));
      // Deep link: select the requested topic and scroll to it; unknown ids are ignored.
      if (selectedTopicId) {
        const target = fetchedTopics.find((t) => t._id === selectedTopicId);
        if (target) {
          setSelectedTopic(target);
          setPendingScrollId(target._id!);
        }
      }
    } catch (err) {
      console.error("Failed to load data:", err);
    } finally {
      setLoading(false);
      setReady(true);
    }
  };

  // Scroll once the cards for the deep-linked topic are rendered.
  useEffect(() => {
    if (pendingScrollId && !loading) {
      scrollToTopic(pendingScrollId);
      setPendingScrollId(null);
    }
  }, [pendingScrollId, loading]);

  // Keep the workspace's selected topic in sync (after the deep link was applied).
  useEffect(() => {
    if (ready) onSelectedTopicIdChange(selectedTopic?._id ?? null);
  }, [ready, selectedTopic]);

  const findElement = (topicId: string) =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-topic-id]")).find(
      (el) => el.dataset.topicId === topicId
    ) ?? null;

  const scrollToTopic = (topicId: string) => {
    const element = findElement(topicId);
    if (!element) return;
    element.scrollIntoView?.({ behavior: "smooth", block: "center" });
    setHighlightedTopic(topicId);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightedTopic(null), 2000);
  };

  const selectTopic = (topicId: string, scroll = false) => {
    const topic = topics.find((t) => t._id === topicId);
    if (!topic) return;
    setSelectedTopic(topic);
    if (scroll) scrollToTopic(topicId);
  };

  const closePane = () => {
    const id = selectedTopic?._id;
    setSelectedTopic(null);
    // Return focus to the card (or tree row) the pane was opened from.
    if (id) setTimeout(() => findElement(id)?.focus(), 0);
  };

  const toggleExpand = (topicId: string) => {
    const next = new Set(expandedNodes);
    if (next.has(topicId)) next.delete(topicId);
    else next.add(topicId);
    setExpandedNodes(next);
  };

  const filteredTopics = filterTopics(topics, { query: searchQuery, subjectFilter: activeSubjectFilter });
  const cards = sortTopics(filteredTopics, sort);
  const topicTree = buildTree(filteredTopics);
  const counts = countBySubject(topics, subjects, "inherited");
  const stats = computeTopicStats(topics, subjects);
  const activeLabel =
    activeSubjectFilter === null
      ? "All topics"
      : activeSubjectFilter === "unassigned"
      ? "Unassigned"
      : subjects.find((s) => s._id === activeSubjectFilter)?.title || "Topics";
  const selectedSubject = selectedTopic
    ? subjects.find((s) => s._id === getTopicSubject(selectedTopic, topics))
    : undefined;

  const emptyCard = `${CARD} px-6 py-16 text-center`;

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-gray-50 dark:bg-gray-900">
      <TopicsHeader stats={stats} searchQuery={searchQuery} onSearchQueryChange={setSearchQuery} modeToggle={modeToggle} />

      <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] xl:h-[calc(100dvh-8rem)] xl:grid-cols-[220px_minmax(0,1fr)_400px] xl:grid-rows-[minmax(0,1fr)]">
        <aside
          aria-label="Subject filter"
          className="min-w-0 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 lg:border-b-0 lg:border-r xl:overflow-y-auto"
        >
          <SubjectRail subjects={subjects} counts={counts} active={activeSubjectFilter} onSelect={setActiveSubjectFilter} />
        </aside>

        <main className="min-w-0 p-3 pb-24 md:p-5 xl:overflow-y-auto xl:pb-5">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-24">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 dark:border-indigo-900 border-t-indigo-600" />
              <p className="mt-6 font-medium text-gray-600 dark:text-gray-400">Loading your knowledge base...</p>
            </div>
          ) : topics.length === 0 ? (
            <div className={emptyCard}>
              <h2 className="mb-2 text-2xl font-bold text-gray-900 dark:text-white">No topics yet</h2>
              <p className="mx-auto max-w-md text-gray-600 dark:text-gray-400">
                Start building your knowledge base by creating your first topic.
              </p>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <ReadToolbar
                heading={activeLabel}
                shown={filteredTopics.length}
                total={topics.length}
                sort={sort}
                onSortChange={setSort}
                layout={layout}
                onLayoutChange={setLayout}
                onExpandAll={() => setExpandedNodes(new Set(topics.map((t) => t._id!)))}
                onCollapseAll={() => setExpandedNodes(new Set())}
              />
              {filteredTopics.length === 0 ? (
                <div className={emptyCard}>
                  <p className="text-gray-600 dark:text-gray-400">No topics match your search.</p>
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className={`mt-4 min-h-11 rounded px-2 text-indigo-700 dark:text-indigo-300 hover:underline ${FOCUS_RING}`}
                  >
                    Clear search
                  </button>
                </div>
              ) : layout === "grid" ? (
                <CardGrid
                  topics={cards}
                  allTopics={topics}
                  subjects={subjects}
                  selectedId={selectedTopic?._id ?? null}
                  highlightedId={highlightedTopic}
                  onSelect={(id) => (selectedTopic?._id === id ? closePane() : selectTopic(id))}
                />
              ) : (
                <div className={`${CARD} p-2`}>
                  <TopicTree
                    nodes={topicTree}
                    expanded={expandedNodes}
                    onToggle={toggleExpand}
                    selectedId={selectedTopic?._id ?? null}
                    onSelect={(id) => selectTopic(id, true)}
                    highlightedId={highlightedTopic}
                    ariaLabel="Topic tree"
                  />
                </div>
              )}
            </div>
          )}
        </main>

        <ReadingPane
          topic={selectedTopic}
          topics={topics}
          subject={selectedSubject}
          onClose={closePane}
          onRequestEdit={onRequestEdit}
          onSelectTopic={(id) => selectTopic(id, true)}
        />
      </div>
    </div>
  );
}
