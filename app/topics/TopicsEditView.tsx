"use client";

import { useState, useEffect, useId, useRef, type FormEvent, type ReactNode } from "react";
import {
  createTopic,
  getTopics,
  getTopic,
  updateTopic,
  deleteTopic,
  linkTopics,
  unlinkTopics,
  createSubject,
  getSubjects,
  getSharedTopicsByMe,
  updateSubject,
  deleteSubject,
  type Topic,
  type Subject,
} from "../actions";
import ShareTopicsModal from "../components/ShareTopicsModal";
import { buildTree, countBySubject, filterTopics, getDescendantIds, getTopicSubject } from "@/lib/topics/tree";
import { computeTopicStats } from "@/lib/topics/stats";
import { readNavCollapsed, writeNavCollapsed } from "@/lib/topics/prefs";
import TopicsHeader from "./components/TopicsHeader";
import TopicNavigator from "./components/TopicNavigator";
import TopicTree from "./components/TopicTree";
import EditorPane, { type TopicFormData } from "./components/EditorPane";
import InfoDrawer from "./components/InfoDrawer";
import useIsDesktop from "./components/useIsDesktop";
import SharedTopicList from "./components/SharedTopicList";
import SharedTopicReader from "./components/SharedTopicReader";
import { SharedEmpty, SharedError, SharedLoading } from "./components/SharedState";
import useSharedTopics from "./useSharedTopics";
import { SHARED_FILTER, filterShared, groupBySharer } from "@/lib/topics/shared";
import { getAdjacentIds } from "@/lib/topics/navigation";
import SubjectPanel from "./components/SubjectPanel";
import SubjectFormModal, { type SubjectFormData } from "./components/SubjectFormModal";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FOCUS_RING } from "./components/styles";

export interface TopicsEditViewProps {
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  activeSubjectFilter: string | null; // null = all, "unassigned" = no subject, "shared" = shared with me, or subjectId
  onActiveSubjectFilterChange: (value: string | null) => void;
  selectedTopicId: string | null;
  onSelectedTopicIdChange: (id: string | null) => void;
  /** "new" opens the create form once after the first load. */
  initialAction?: "new" | null;
  onActionConsumed?: () => void;
  /** Read/Edit toggle rendered by the workspace, shown in the header. */
  modeToggle?: ReactNode;
  /** Show the read-only "Shared with me" source (`featureFlags.social.sharedTopics`). */
  sharedEnabled?: boolean;
}

const EMPTY_FORM: TopicFormData = { title: "", description: "", parentTopicId: "", subjectId: "" };
const EMPTY_SUBJECT_FORM: SubjectFormData = { title: "", description: "", color: "#6366f1" };

// Tiptap reports an empty document as "<p></p>"; treat it as empty so it does not count as a change.
const normalizeDescription = (html: string) => (html === "<p></p>" ? "" : html);
const toForm = (topic: Topic): TopicFormData => ({
  title: topic.title,
  description: topic.description,
  parentTopicId: topic.parentTopicId || "",
  subjectId: topic.subjectId || "",
});
const sameForm = (a: TopicFormData, b: TopicFormData) =>
  a.title === b.title &&
  normalizeDescription(a.description) === normalizeDescription(b.description) &&
  a.parentTopicId === b.parentTopicId &&
  a.subjectId === b.subjectId;

export default function TopicsEditView({
  searchQuery,
  onSearchQueryChange: setSearchQuery,
  activeSubjectFilter,
  onActiveSubjectFilterChange: setActiveSubjectFilter,
  selectedTopicId,
  onSelectedTopicIdChange,
  initialAction = null,
  onActionConsumed,
  modeToggle,
  sharedEnabled = false,
}: TopicsEditViewProps) {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [createBaseline, setCreateBaseline] = useState<TopicFormData>(EMPTY_FORM);
  const [editingSubject, setEditingSubject] = useState<Subject | null>(null);
  const [formData, setFormData] = useState<TopicFormData>(EMPTY_FORM);
  const [subjectFormData, setSubjectFormData] = useState<SubjectFormData>(EMPTY_SUBJECT_FORM);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [expandedNodes, setExpandedNodes] = useState<Set<string>>(new Set());
  const [selectedTopicIds, setSelectedTopicIds] = useState<Set<string>>(new Set());
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [showSubjectForm, setShowSubjectForm] = useState(false);
  const [navCollapsed, setNavCollapsed] = useState(false);
  const [navHidden, setNavHidden] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const drawerId = useId();
  const isDesktop = useIsDesktop();
  const [ready, setReady] = useState(false);
  const [formKey, setFormKey] = useState(0);
  // Shared topics are loaded separately, never merged into `topics`, and are never editable.
  const shared = useSharedTopics(sharedEnabled);
  const [selectedSharedId, setSelectedSharedId] = useState<string | null>(null);
  const [pendingDeepLink, setPendingDeepLink] = useState<string | null>(selectedTopicId);
  const [sharedWithByTopic, setSharedWithByTopic] = useState<Record<string, string[]>>({});
  const inSharedSource = sharedEnabled && activeSubjectFilter === SHARED_FILTER;

  const isDirty = creating
    ? !sameForm(formData, createBaseline)
    : selectedTopic
    ? !sameForm(formData, toForm(selectedTopic))
    : false;
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;
  // Read after awaits, where `selectedTopic` from the closure may be out of date.
  const openIdRef = useRef<string | undefined>(undefined);
  openIdRef.current = selectedTopic?._id;

  // The collapsed preference is browser-local; read it after mount to avoid a hydration mismatch.
  useEffect(() => {
    setNavCollapsed(readNavCollapsed());
  }, []);

  const handleCollapsedChange = (value: boolean) => {
    setNavCollapsed(value);
    writeNavCollapsed(value);
  };

  // The Info drawer only exists for a saved topic; close it whenever that editor goes away.
  useEffect(() => {
    if (!selectedTopic || creating) setDrawerOpen(false);
  }, [selectedTopic, creating]);

  useEffect(() => {
    const init = async () => {
      await loadTopicsAndSubjects();
      // Deep link: select the requested topic; unknown or not-owned ids are ignored.
      // Own topics first; an id that is not owned is checked against the shared list afterwards.
      if (selectedTopicId) {
        try {
          const topic = await getTopic(selectedTopicId);
          if (topic) {
            openTopic(topic);
            setPendingDeepLink(null);
            if (activeSubjectFilter === SHARED_FILTER) setActiveSubjectFilter(null);
          }
        } catch {
          // ignore invalid ids
        }
      }
      if (initialAction === "new") {
        startCreate(EMPTY_FORM);
        onActionConsumed?.();
        setPendingDeepLink(null);
      }
      setReady(true);
    };
    init();
  }, []);

  // Resolve a non-owned deep link against the shared list only (server-verified friend shares).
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
    if (!ready || pendingDeepLink) return;
    onSelectedTopicIdChange(inSharedSource ? selectedSharedId : selectedTopic?._id ?? selectedSharedId ?? null);
  }, [ready, pendingDeepLink, selectedTopic, selectedSharedId, inSharedSource]);

  // Names of friends each own topic is shared with, for the Info drawer. Failures are ignored.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const shares = await getSharedTopicsByMe();
        const map: Record<string, string[]> = {};
        for (const share of shares) {
          const names = Object.values(share.sharedWithNames ?? {});
          for (const id of share.topicIds ?? []) {
            map[id] = Array.from(new Set([...(map[id] ?? []), ...names]));
          }
        }
        if (!cancelled) setSharedWithByTopic(map);
      } catch {
        // indicator is optional
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const loadTopicsAndSubjects = async (opts: { resetForm?: boolean } = {}) => {
    setLoading(true);
    try {
      const [fetchedTopics, fetchedSubjects] = await Promise.all([getTopics(), getSubjects()]);
      setTopics(fetchedTopics);
      setSubjects(fetchedSubjects);
      setExpandedNodes(new Set(fetchedTopics.map((t) => t._id!)));
      if (selectedTopic) {
        const refreshed = await getTopic(selectedTopic._id!);
        if (refreshed) {
          setSelectedTopic(refreshed);
          // Never overwrite edits the user has not saved (for example after linking a topic).
          if (opts.resetForm || !dirtyRef.current) setFormData(toForm(refreshed));
        }
      }
    } catch {
      setError("Failed to load topics");
    } finally {
      setLoading(false);
    }
  };

  const confirmDiscard = () => !dirtyRef.current || confirm("Discard unsaved changes?");

  const clearMessages = () => {
    setError(null);
    setSuccess(null);
  };

  const openTopic = (topic: Topic) => {
    setSelectedSharedId(null);
    setSelectedTopic(topic);
    setCreating(false);
    setFormData(toForm(topic));
    setFormKey((k) => k + 1);
  };

  const startCreate = (initial: TopicFormData) => {
    setSelectedTopic(null);
    setCreating(true);
    setCreateBaseline(initial);
    setFormData(initial);
    setFormKey((k) => k + 1);
    clearMessages();
  };

  const closeEditor = () => {
    setCreating(false);
    setFormData(EMPTY_FORM);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearMessages();

    const formDataObj = new FormData();
    formDataObj.append("title", formData.title);
    formDataObj.append("description", formData.description);
    formDataObj.append("parentTopicId", formData.parentTopicId);
    formDataObj.append("subjectId", formData.subjectId);

    if (!creating && selectedTopic) {
      const result = await updateTopic(selectedTopic._id!, formDataObj);
      if (result.success) {
        setSuccess("Topic updated successfully!");
        await loadTopicsAndSubjects({ resetForm: true });
      } else setError(result.error || "Failed to update topic");
    } else {
      const result = await createTopic(formDataObj);
      if (result.success) {
        setSuccess("Topic created successfully!");
        closeEditor();
        await loadTopicsAndSubjects();
      } else setError(result.error || "Failed to create topic");
    }
  };

  const handleSubjectSubmit = async (e: FormEvent) => {
    e.preventDefault();
    clearMessages();

    const formDataObj = new FormData();
    formDataObj.append("title", subjectFormData.title);
    formDataObj.append("description", subjectFormData.description);
    formDataObj.append("color", subjectFormData.color);

    if (editingSubject) {
      const result = await updateSubject(editingSubject._id!, formDataObj);
      if (result.success) {
        setSuccess("Subject updated successfully!");
        setEditingSubject(null);
        setSubjectFormData(EMPTY_SUBJECT_FORM);
        setShowSubjectForm(false);
        await loadTopicsAndSubjects();
      } else setError(result.error || "Failed to update subject");
    } else {
      const result = await createSubject(formDataObj);
      if (result.success) {
        setSuccess("Subject created successfully!");
        setSubjectFormData(EMPTY_SUBJECT_FORM);
        setShowSubjectForm(false);
        await loadTopicsAndSubjects();
      } else setError(result.error || "Failed to create subject");
    }
  };

  const handleEditSubject = (subject: Subject) => {
    setEditingSubject(subject);
    setSubjectFormData({ title: subject.title, description: subject.description, color: subject.color || "#6366f1" });
    setShowSubjectForm(true);
    clearMessages();
  };

  const handleCancelSubject = () => {
    setEditingSubject(null);
    setSubjectFormData(EMPTY_SUBJECT_FORM);
    setShowSubjectForm(false);
    clearMessages();
  };

  const handleDelete = async (topicId: string) => {
    const descendants = getDescendantIds(topicId, topics);
    const count = descendants.size;
    const target = count
      ? `this topic and its ${count} ${count === 1 ? "subtopic" : "subtopics"}? Notes attached to them`
      : "this topic? Notes attached to it";
    if (!confirm(`Delete ${target} will also be deleted. This cannot be undone.`)) return;
    clearMessages();
    const result = await deleteTopic(topicId);
    if (result.success) {
      setSuccess("Topic deleted successfully!");
      const openId = openIdRef.current;
      if (openId && (openId === topicId || descendants.has(openId))) {
        setSelectedTopic(null);
        setFormData(EMPTY_FORM);
      }
      await loadTopicsAndSubjects();
    } else setError(result.error || "Failed to delete topic");
  };

  const handleDeleteSubject = async (subjectId: string) => {
    if (!confirm("Are you sure you want to delete this subject? Topics under this subject will become unassigned.")) return;
    clearMessages();
    const result = await deleteSubject(subjectId);
    if (result.success) {
      setSuccess("Subject deleted successfully!");
      if (activeSubjectFilter === subjectId) setActiveSubjectFilter(null);
      await loadTopicsAndSubjects();
    } else setError(result.error || "Failed to delete subject");
  };

  const handleTopicClick = async (topicId: string) => {
    if (topicId === selectedTopic?._id && !creating) return;
    if (!confirmDiscard()) return;
    const topic = await getTopic(topicId);
    if (topic) openTopic(topic);
  };

  const handleLinkTopic = async (linkedTopicId: string) => {
    if (!selectedTopic) return;
    setError(null);
    const result = await linkTopics(selectedTopic._id!, linkedTopicId);
    if (result.success) {
      setSuccess("Topics linked successfully!");
      await loadTopicsAndSubjects();
    } else setError(result.error || "Failed to link topics");
  };

  const handleUnlinkTopic = async (linkedTopicId: string) => {
    if (!selectedTopic) return;
    setError(null);
    const result = await unlinkTopics(selectedTopic._id!, linkedTopicId);
    if (result.success) {
      setSuccess("Topics unlinked successfully!");
      await loadTopicsAndSubjects();
    } else setError(result.error || "Failed to unlink topics");
  };

  // Choosing a subject only filters; the open topic and unsaved edits are left alone.
  const handleSubjectFilterChange = (value: string | null) => {
    if (value !== SHARED_FILTER) setSelectedSharedId(null);
    setActiveSubjectFilter(value);
  };

  // Shared topics only ever open in the read-only reader, never in the editor.
  const handleSharedClick = (id: string) => {
    if (id === selectedSharedId) return;
    if (!confirmDiscard()) return;
    setSelectedTopic(null);
    setCreating(false);
    setFormData(EMPTY_FORM);
    setSelectedSharedId(id);
  };

  // Breadcrumb subject: leave the open topic and show that subject's panel.
  const handleBreadcrumbSubject = (subjectId: string) => {
    if (!confirmDiscard()) return;
    setActiveSubjectFilter(subjectId);
    setSelectedTopic(null);
    setCreating(false);
    setFormData(EMPTY_FORM);
  };

  const handleNewTopic = () => {
    if (!confirmDiscard()) return;
    const inShared = activeSubjectFilter === SHARED_FILTER;
    const subjectId =
      activeSubjectFilter && activeSubjectFilter !== "unassigned" && !inShared ? activeSubjectFilter : "";
    // Creating an own topic leaves the Shared source.
    if (inShared) {
      setSelectedSharedId(null);
      setActiveSubjectFilter(null);
    }
    startCreate({ ...EMPTY_FORM, subjectId });
  };

  const handleAddSubTopic = () => {
    if (!selectedTopic || !confirmDiscard()) return;
    startCreate({
      ...EMPTY_FORM,
      parentTopicId: selectedTopic._id!,
      subjectId: getTopicSubject(selectedTopic, topics) ?? "",
    });
  };

  const handleDiscard = () => {
    if (creating) {
      if (confirmDiscard()) closeEditor();
    } else if (selectedTopic) {
      setFormData(toForm(selectedTopic));
      setFormKey((k) => k + 1);
    }
  };

  const toggleExpand = (topicId: string) => {
    const next = new Set(expandedNodes);
    if (next.has(topicId)) next.delete(topicId);
    else next.add(topicId);
    setExpandedNodes(next);
  };

  const toggleTopicSelection = (topicId: string) => {
    const next = new Set(selectedTopicIds);
    if (next.has(topicId)) next.delete(topicId);
    else next.add(topicId);
    setSelectedTopicIds(next);
  };

  const filteredTopics = filterTopics(topics, { query: searchQuery, subjectFilter: activeSubjectFilter });
  const filteredIds = filteredTopics.map((t) => t._id!);
  const allFilteredSelected = filteredIds.length > 0 && filteredIds.every((id) => selectedTopicIds.has(id));

  const handleSelectAll = () => {
    const next = new Set(selectedTopicIds);
    if (allFilteredSelected) filteredIds.forEach((id) => next.delete(id));
    else filteredIds.forEach((id) => next.add(id));
    setSelectedTopicIds(next);
  };

  const handleShareClick = () => {
    if (selectedTopicIds.size === 0) {
      setError("Please select at least one topic to share");
      return;
    }
    setIsShareModalOpen(true);
  };

  const handleShareSuccess = () => {
    setSelectedTopicIds(new Set());
    setSuccess("Topics shared successfully!");
    setTimeout(() => setSuccess(null), 3000);
  };

  const topicTree = buildTree(filteredTopics);
  const counts = countBySubject(topics, subjects, "direct");
  const stats = computeTopicStats(topics, subjects);
  const filteredShared = filterShared(shared.items, searchQuery);
  const selectedShared = shared.items.find((t) => t._id === selectedSharedId) ?? null;
  const { prev: sharedPrevId, next: sharedNextId } = getAdjacentIds(
    filteredShared.map((t) => t._id!),
    selectedShared?._id ?? null
  );
  const sharedPeople = groupBySharer(shared.items).length;
  const activeSubject =
    activeSubjectFilter && activeSubjectFilter !== "unassigned" && activeSubjectFilter !== SHARED_FILTER
      ? subjects.find((s) => s._id === activeSubjectFilter) ?? null
      : null;
  const hideNavigator = navHidden && isDesktop && !inSharedSource;
  const gridCols = hideNavigator
    ? "lg:grid-cols-[minmax(0,1fr)]"
    : navCollapsed
    ? "lg:grid-cols-[56px_minmax(0,1fr)]"
    : "lg:grid-cols-[264px_minmax(0,1fr)]";

  const actions = (
    <>
      {selectedTopicIds.size > 0 && !inSharedSource && (
        <button
          type="button"
          onClick={handleShareClick}
          aria-label={`Share ${selectedTopicIds.size} Topic${selectedTopicIds.size > 1 ? "s" : ""}`}
          className={BTN_SECONDARY}
        >
          Share ({selectedTopicIds.size})
        </button>
      )}
      <button type="button" onClick={handleNewTopic} className={BTN_PRIMARY}>
        <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
        </svg>
        New topic
      </button>
    </>
  );

  const banner = (kind: "success" | "error", text: string, dismiss: () => void) => (
    <div
      role={kind === "error" ? "alert" : "status"}
      className={`mb-3 flex items-center gap-3 rounded-xl border p-3 text-sm ${
        kind === "success"
          ? "border-green-200 dark:border-green-800 bg-green-50 dark:bg-green-900/30 text-green-800 dark:text-green-200"
          : "border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-900/30 text-red-800 dark:text-red-200"
      }`}
    >
      <span className="flex-1">{text}</span>
      <button type="button" aria-label="Dismiss message" onClick={dismiss} className={`flex min-h-11 min-w-11 items-center justify-center rounded-lg hover:opacity-70 md:min-h-8 md:min-w-8 ${FOCUS_RING}`}>
        <span aria-hidden="true">✕</span>
      </button>
    </div>
  );

  const showEditor = creating || !!selectedTopic;
  const showSubjectPanel = !!activeSubject && !showEditor;
  const showDrawer = !!selectedTopic && !creating && !inSharedSource;

  let sharedNav: ReactNode = null;
  if (inSharedSource) {
    sharedNav =
      shared.status === "loading" ? (
        <SharedLoading />
      ) : shared.status === "error" ? (
        <SharedError onRetry={shared.reload} />
      ) : shared.items.length === 0 ? (
        <SharedEmpty />
      ) : (
        <>
          <p className="mb-2 px-1 text-xs text-gray-600 dark:text-gray-400">
            {`${shared.items.length} shared by ${sharedPeople} ${sharedPeople === 1 ? "person" : "people"}`}
          </p>
          {filteredShared.length === 0 ? (
            <p className="py-8 text-center text-sm text-gray-600 dark:text-gray-400">No topics found</p>
          ) : (
            <SharedTopicList items={filteredShared} selectedId={selectedShared?._id ?? null} onSelect={handleSharedClick} />
          )}
        </>
      );
  }

  // The Expand editor toggle lives in the editor; without one open, bring the navigator back.
  useEffect(() => {
    if (!showEditor) setNavHidden(false);
  }, [showEditor]);

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-gray-50 dark:bg-gray-900">
      <TopicsHeader
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        modeToggle={modeToggle}
        actions={actions}
      />

      <div className={`grid grid-cols-1 lg:h-[calc(100dvh-7.25rem)] lg:grid-rows-[minmax(0,1fr)] ${gridCols}`}>
        {!hideNavigator && (
          <TopicNavigator
            subjects={subjects}
            counts={counts}
            active={activeSubjectFilter}
            onSelect={handleSubjectFilterChange}
            showUnassigned={topics.some((t) => !t.subjectId)}
            onAddSubject={() => {
              setEditingSubject(null);
              setSubjectFormData(EMPTY_SUBJECT_FORM);
              setShowSubjectForm(true);
            }}
            onEditSubject={handleEditSubject}
            onDeleteSubject={handleDeleteSubject}
            collapsed={navCollapsed}
            onCollapsedChange={handleCollapsedChange}
            stats={stats}
            sharedCount={sharedEnabled ? shared.items.length : undefined}
            topicsHeading={inSharedSource ? undefined : { count: filteredTopics.length }}
            selectAll={
              inSharedSource
                ? undefined
                : {
                    label: allFilteredSelected ? "Deselect all" : "Select all",
                    onClick: handleSelectAll,
                    visible: filteredTopics.length > 0,
                  }
            }
          >
            {inSharedSource ? (
              sharedNav
            ) : loading ? (
              <div className="flex flex-col items-center justify-center py-10">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-indigo-200 dark:border-indigo-900 border-t-indigo-600" />
                <p className="mt-3 text-sm text-gray-600 dark:text-gray-400">Loading...</p>
              </div>
            ) : topicTree.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm text-gray-600 dark:text-gray-400">{searchQuery ? "No topics found" : "No topics in this view"}</p>
                <button type="button" onClick={handleNewTopic} className={`${BTN_PRIMARY} mt-4`}>
                  Add Topic
                </button>
              </div>
            ) : (
              <TopicTree
                nodes={topicTree}
                expanded={expandedNodes}
                onToggle={toggleExpand}
                selectedId={selectedTopic?._id ?? null}
                onSelect={handleTopicClick}
                selectable
                checkedIds={selectedTopicIds}
                onCheck={toggleTopicSelection}
              />
            )}
          </TopicNavigator>
        )}

        {/* Main column: editor, subject panel or empty state; the Info drawer overlays its right edge */}
        <div className="relative min-h-0 min-w-0">
          {showDrawer && selectedTopic && (
            <InfoDrawer
              id={drawerId}
              open={drawerOpen}
              onClose={() => setDrawerOpen(false)}
              topic={selectedTopic}
              topics={topics}
              subjects={subjects}
              onSelectTopic={handleTopicClick}
              onAddSubTopic={handleAddSubTopic}
              onDelete={() => handleDelete(selectedTopic._id!)}
              sharedWith={sharedWithByTopic[selectedTopic._id!]}
            />
          )}
          <main className="min-w-0 lg:h-full lg:overflow-y-auto">
            {(success || error) && (
              <div className="px-3 pt-3 md:px-8">
                {success && banner("success", success, () => setSuccess(null))}
                {error && banner("error", error, () => setError(null))}
              </div>
            )}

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
                  onPrev={() => sharedPrevId && handleSharedClick(sharedPrevId)}
                  onNext={() => sharedNextId && handleSharedClick(sharedNextId)}
                  onClose={() => setSelectedSharedId(null)}
                  onSelectTopic={handleSharedClick}
                />
              )
            ) : showSubjectPanel && activeSubject ? (
              <div className="p-3 md:p-5">
                <SubjectPanel
                  subject={activeSubject}
                  topics={topics}
                  onEdit={() => handleEditSubject(activeSubject)}
                  onDelete={() => handleDeleteSubject(activeSubject._id!)}
                  onSelectTopic={handleTopicClick}
                  onAddTopic={() => startCreate({ ...EMPTY_FORM, subjectId: activeSubject._id! })}
                />
              </div>
            ) : showEditor ? (
              <EditorPane
                key={formKey}
                mode={creating ? "create" : "edit"}
                topic={creating ? null : selectedTopic}
                topics={topics}
                subjects={subjects}
                formData={formData}
                onChange={setFormData}
                isDirty={isDirty}
                onSubmit={handleSubmit}
                onDiscard={handleDiscard}
                onSelectTopic={handleTopicClick}
                onSelectSubject={handleBreadcrumbSubject}
                onLink={handleLinkTopic}
                onUnlink={handleUnlinkTopic}
                drawerOpen={drawerOpen}
                drawerId={drawerId}
                onToggleDrawer={() => setDrawerOpen((o) => !o)}
                navHidden={navHidden}
                onToggleNavHidden={() => setNavHidden((h) => !h)}
              />
            ) : (
              <div className="p-3 md:p-5">
                <div className={`${CARD} flex flex-col items-center justify-center px-6 py-20 text-center`}>
                  <h2 className="mb-2 text-xl font-bold text-gray-900 dark:text-white">Select a Topic</h2>
                  <p className="mb-6 max-w-md text-gray-600 dark:text-gray-400">
                    Choose a topic from the navigator to view and edit it, or create a new one to get started.
                  </p>
                  <button type="button" onClick={handleNewTopic} className={BTN_PRIMARY}>
                    Create a topic
                  </button>
                </div>
              </div>
            )}
          </main>
        </div>
      </div>

      <ShareTopicsModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        selectedTopicIds={Array.from(selectedTopicIds)}
        onSuccess={handleShareSuccess}
      />

      {showSubjectForm && (
        <SubjectFormModal
          isEditing={!!editingSubject}
          formData={subjectFormData}
          onChange={setSubjectFormData}
          onSubmit={handleSubjectSubmit}
          onCancel={handleCancelSubject}
        />
      )}
    </div>
  );
}
