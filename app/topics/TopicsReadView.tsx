"use client";

import { useState, useEffect, useRef, type ReactNode } from "react";
import { getTopics, getSubjects, type Topic, type Subject } from "../actions";
import { buildTree, countBySubject, filterTopics, getTopicSubject } from "@/lib/topics/tree";
import { computeTopicStats } from "@/lib/topics/stats";
import { flattenTreeIds, getAdjacentIds } from "@/lib/topics/navigation";
import { sortTopics, type SortKey } from "@/lib/topics/sort";
import TopicsHeader from "./components/TopicsHeader";
import TopicNavigator from "./components/TopicNavigator";
import TopicTree from "./components/TopicTree";
import TopicList from "./components/TopicList";
import ListControls, { type ReadLayout } from "./components/ListControls";
import TopicReader from "./components/TopicReader";
import SharedTopicList from "./components/SharedTopicList";
import SharedTopicReader from "./components/SharedTopicReader";
import { SharedEmpty, SharedError, SharedLoading } from "./components/SharedState";
import useSharedTopics from "./useSharedTopics";
import { SHARED_FILTER, filterShared, groupBySharer } from "@/lib/topics/shared";
import { CARD, FOCUS_RING } from "./components/styles";

export interface TopicsReadViewProps {
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  activeSubjectFilter: string | null; // null = all, "unassigned" = no subject, "shared" = shared with me, or subjectId
  onActiveSubjectFilterChange: (value: string | null) => void;
  selectedTopicId: string | null;
  onSelectedTopicIdChange: (id: string | null) => void;
  /** Switch the workspace to Edit mode with this topic selected. */
  onRequestEdit: (topicId: string) => void;
  /** Read/Edit toggle rendered by the workspace, shown in the header. */
  modeToggle?: ReactNode;
  /** Show the "Shared with me" source (`featureFlags.social.sharedTopics`). */
  sharedEnabled?: boolean;
}

export default function TopicsReadView({
  searchQuery,
  onSearchQueryChange: setSearchQuery,
  activeSubjectFilter,
  onActiveSubjectFilterChange: setWorkspaceFilter,
  selectedTopicId,
  onSelectedTopicIdChange,
  onRequestEdit,
  modeToggle,
  sharedEnabled = false,
}: TopicsReadViewProps) {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [loading, setLoading] = useState(true);
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [highlightedTopic, setHighlightedTopic] = useState<string | null>(null);
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);
  const [layout, setLayout] = useState<ReadLayout>("list");
  const [sort, setSort] = useState<SortKey>("title");
  const [ready, setReady] = useState(false);
  const [pendingScrollId, setPendingScrollId] = useState<string | null>(null);
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Shared topics are loaded separately and never merged into `topics`.
  const shared = useSharedTopics(sharedEnabled);
  const [selectedSharedId, setSelectedSharedId] = useState<string | null>(null);
  // A deep-linked id that is not one of the user's own topics is checked against the shared list.
  const [pendingDeepLink, setPendingDeepLink] = useState<string | null>(selectedTopicId);
  // Leaving or entering the Shared source drops the selection that belongs to the other source.
  const setActiveSubjectFilter = (value: string | null) => {
    if (value === SHARED_FILTER) setSelectedTopic(null);
    else setSelectedSharedId(null);
    setWorkspaceFilter(value);
  };
  const inSharedSource = sharedEnabled && activeSubjectFilter === SHARED_FILTER;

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
          setPendingDeepLink(null);
          if (activeSubjectFilter === SHARED_FILTER) setActiveSubjectFilter(null);
        }
      }
    } catch (err) {
      console.error("Failed to load data:", err);
    } finally {
      setLoading(false);
      setReady(true);
    }
  };

  // Scroll once the list items for the deep-linked topic are rendered.
  useEffect(() => {
    if (pendingScrollId && !loading) {
      scrollToTopic(pendingScrollId);
      setPendingScrollId(null);
    }
  }, [pendingScrollId, loading]);

  // Own topics were checked first; now resolve the deep link against the shared list only.
  useEffect(() => {
    if (!ready || !pendingDeepLink || shared.status === "loading") return;
    const target = shared.items.find((t) => t._id === pendingDeepLink);
    if (target) {
      setSelectedSharedId(target._id!);
      if (activeSubjectFilter !== SHARED_FILTER) setActiveSubjectFilter(SHARED_FILTER);
    }
    setPendingDeepLink(null);
  }, [ready, pendingDeepLink, shared.status, shared.items]);

  // Keep the workspace's selected topic in sync (after the deep link was applied).
  useEffect(() => {
    if (ready && !pendingDeepLink) onSelectedTopicIdChange(selectedTopic?._id ?? selectedSharedId ?? null);
  }, [ready, pendingDeepLink, selectedTopic, selectedSharedId]);

  const findElement = (topicId: string) =>
    Array.from(document.querySelectorAll<HTMLElement>("[data-topic-id]")).find(
      (el) => el.dataset.topicId === topicId
    ) ?? null;

  const scrollToTopic = (topicId: string, highlight = true) => {
    const element = findElement(topicId);
    if (!element) return;
    element.scrollIntoView?.({ behavior: "smooth", block: highlight ? "center" : "nearest" });
    if (!highlight) return;
    setHighlightedTopic(topicId);
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightedTopic(null), 2000);
  };

  const selectTopic = (topicId: string, scroll = false) => {
    const topic = topics.find((t) => t._id === topicId);
    if (!topic) return;
    setSelectedSharedId(null);
    setSelectedTopic(topic);
    if (scroll) scrollToTopic(topicId);
  };

  // Phone reader only (Back / Escape); the desktop reader has no close.
  const closePane = () => {
    const id = selectedTopic?._id;
    setSelectedTopic(null);
    // Return focus to the list item (or tree row) the reader was opened from.
    if (id) setTimeout(() => findElement(id)?.focus(), 0);
  };

  const selectShared = (id: string) => {
    setSelectedTopic(null);
    setSelectedSharedId(id);
  };

  const closeSharedPane = () => {
    const id = selectedSharedId;
    setSelectedSharedId(null);
    if (id) setTimeout(() => findElement(id)?.focus(), 0);
  };

  const toggleExpand = (topicId: string) => {
    const next = new Set(expandedNodes);
    if (next.has(topicId)) next.delete(topicId);
    else next.add(topicId);
    setExpandedNodes(next);
  };

  const filteredTopics = filterTopics(topics, { query: searchQuery, subjectFilter: activeSubjectFilter });
  const sortedTopics = sortTopics(filteredTopics, sort);
  const topicTree = buildTree(filteredTopics);
  const counts = countBySubject(topics, subjects, "inherited");
  const stats = computeTopicStats(topics, subjects);
  const selectedSubject = selectedTopic
    ? subjects.find((s) => s._id === getTopicSubject(selectedTopic, topics))
    : undefined;

  // One ordered id list drives both the list and Previous/Next.
  const orderedIds = layout === "tree" ? flattenTreeIds(topicTree) : sortedTopics.map((t) => t._id!);
  const { prev: prevId, next: nextId } = getAdjacentIds(orderedIds, selectedTopic?._id ?? null);
  const goTo = (id: string | null) => {
    if (!id) return;
    selectTopic(id);
    // Wait for the list to re-render before scrolling.
    setTimeout(() => scrollToTopic(id, false), 0);
  };

  const filteredShared = filterShared(shared.items, searchQuery);
  const selectedShared = shared.items.find((t) => t._id === selectedSharedId) ?? null;
  const sharedIds = filteredShared.map((t) => t._id!);
  const { prev: sharedPrevId, next: sharedNextId } = getAdjacentIds(sharedIds, selectedShared?._id ?? null);
  const goToShared = (id: string | null) => {
    if (!id) return;
    selectShared(id);
    setTimeout(() => scrollToTopic(id, false), 0);
  };

  const emptyCard = `${CARD} px-6 py-16 text-center`;

  let navBody: ReactNode = null;
  if (inSharedSource) {
    const people = groupBySharer(shared.items).length;
    navBody =
      shared.status === "loading" ? (
        <SharedLoading />
      ) : shared.status === "error" ? (
        <SharedError onRetry={shared.reload} />
      ) : shared.items.length === 0 ? (
        <SharedEmpty />
      ) : (
        <>
          <p className="mb-2 px-1 text-xs text-gray-600 dark:text-gray-400">
            {`${shared.items.length} shared by ${people} ${people === 1 ? "person" : "people"}`}
          </p>
          {filteredShared.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-gray-600 dark:text-gray-400">No topics match your search.</p>
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className={`mt-3 min-h-11 rounded px-2 text-sm text-indigo-700 dark:text-indigo-300 hover:underline ${FOCUS_RING}`}
              >
                Clear search
              </button>
            </div>
          ) : (
            <SharedTopicList items={filteredShared} selectedId={selectedShared?._id ?? null} onSelect={selectShared} />
          )}
        </>
      );
  } else if (!loading && topics.length > 0) {
    navBody = (
      <>
        <ListControls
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
          <div className="py-8 text-center">
            <p className="text-sm text-gray-600 dark:text-gray-400">No topics match your search.</p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className={`mt-3 min-h-11 rounded px-2 text-sm text-indigo-700 dark:text-indigo-300 hover:underline ${FOCUS_RING}`}
            >
              Clear search
            </button>
          </div>
        ) : layout === "list" ? (
          <TopicList
            topics={sortedTopics}
            allTopics={topics}
            subjects={subjects}
            selectedId={selectedTopic?._id ?? null}
            highlightedId={highlightedTopic}
            onSelect={(id) => selectTopic(id)}
          />
        ) : (
          <TopicTree
            nodes={topicTree}
            expanded={expandedNodes}
            onToggle={toggleExpand}
            selectedId={selectedTopic?._id ?? null}
            onSelect={(id) => selectTopic(id, true)}
            highlightedId={highlightedTopic}
            ariaLabel="Topic tree"
          />
        )}
      </>
    );
  }

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-gray-50 dark:bg-gray-900">
      <TopicsHeader searchQuery={searchQuery} onSearchQueryChange={setSearchQuery} modeToggle={modeToggle} />

      <div className="grid grid-cols-1 lg:h-[calc(100dvh-7.25rem)] lg:grid-cols-[300px_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)]">
        <TopicNavigator
          ariaLabel="Topic list"
          collapsible={false}
          subjects={subjects}
          counts={counts}
          active={activeSubjectFilter}
          onSelect={setActiveSubjectFilter}
          stats={stats}
          sharedCount={sharedEnabled ? shared.items.length : undefined}
        >
          {navBody}
        </TopicNavigator>

        <main className="min-h-0 min-w-0 lg:h-full">
          {inSharedSource ? (
            shared.status === "ready" && shared.items.length === 0 ? (
              <div className="p-3 md:p-5">
                <SharedEmpty variant="main" />
              </div>
            ) : (
              <SharedTopicReader
                topic={selectedShared}
                sharedTopics={shared.items}
                prevId={sharedPrevId}
                nextId={sharedNextId}
                onPrev={() => goToShared(sharedPrevId)}
                onNext={() => goToShared(sharedNextId)}
                onClose={closeSharedPane}
                onSelectTopic={selectShared}
              />
            )
          ) : loading ? (
            <div className="flex flex-col items-center justify-center py-24">
              <div className="h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 dark:border-indigo-900 border-t-indigo-600" />
              <p className="mt-6 font-medium text-gray-600 dark:text-gray-400">Loading your knowledge base...</p>
            </div>
          ) : topics.length === 0 ? (
            <div className="p-3 md:p-5">
              <div className={emptyCard}>
                <h2 className="mb-2 text-2xl font-bold text-gray-900 dark:text-white">No topics yet</h2>
                <p className="mx-auto max-w-md text-gray-600 dark:text-gray-400">
                  Start building your knowledge base by creating your first topic.
                </p>
              </div>
            </div>
          ) : (
            <TopicReader
              topic={selectedTopic}
              topics={topics}
              subject={selectedSubject}
              prevId={prevId}
              nextId={nextId}
              onPrev={() => goTo(prevId)}
              onNext={() => goTo(nextId)}
              onClose={closePane}
              onRequestEdit={onRequestEdit}
              onSelectTopic={(id) => selectTopic(id, true)}
              onSelectSubject={setActiveSubjectFilter}
            />
          )}
        </main>
      </div>

      <p role="status" className="sr-only">
        {selectedTopic
          ? `Showing ${selectedTopic.title}`
          : inSharedSource && selectedShared
          ? `Showing ${selectedShared.title}`
          : ""}
      </p>
    </div>
  );
}
