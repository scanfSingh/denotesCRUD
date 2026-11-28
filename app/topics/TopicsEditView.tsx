"use client";

import { useState, useEffect, useRef, type FormEvent, type ReactNode } from "react";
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
  updateSubject,
  deleteSubject,
  type Topic,
  type Subject,
} from "../actions";
import ShareTopicsModal from "../components/ShareTopicsModal";
import { buildTree, countBySubject, filterTopics, getTopicSubject } from "@/lib/topics/tree";
import { computeTopicStats } from "@/lib/topics/stats";
import TopicsHeader from "./components/TopicsHeader";
import SubjectRail from "./components/SubjectRail";
import TopicTree from "./components/TopicTree";
import EditorPane, { type TopicFormData } from "./components/EditorPane";
import ContextColumn from "./components/ContextColumn";
import SubjectPanel from "./components/SubjectPanel";
import SubjectFormModal, { type SubjectFormData } from "./components/SubjectFormModal";
import { BTN_PRIMARY, BTN_SECONDARY, CARD, FOCUS_RING } from "./components/styles";

export interface TopicsEditViewProps {
  searchQuery: string;
  onSearchQueryChange: (value: string) => void;
  activeSubjectFilter: string | null; // null = all, "unassigned" = no subject, or subjectId
  onActiveSubjectFilterChange: (value: string | null) => void;
  selectedTopicId: string | null;
  onSelectedTopicIdChange: (id: string | null) => void;
  /** "new" opens the create form once after the first load. */
  initialAction?: "new" | null;
  onActionConsumed?: () => void;
  /** Read/Edit toggle rendered by the workspace, shown in the header. */
  modeToggle?: ReactNode;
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
}: TopicsEditViewProps) {
  const [topics, setTopics] = useState<Topic[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [selectedTopic, setSelectedTopic] = useState<Topic | null>(null);
  const [selectedSubject, setSelectedSubject] = useState<Subject | null>(null);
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
  const [treeOpen, setTreeOpen] = useState(true);
  const [ready, setReady] = useState(false);
  const [formKey, setFormKey] = useState(0);

  const isDirty = creating
    ? !sameForm(formData, createBaseline)
    : selectedTopic
    ? !sameForm(formData, toForm(selectedTopic))
    : false;
  const dirtyRef = useRef(isDirty);
  dirtyRef.current = isDirty;

  useEffect(() => {
    const init = async () => {
      await loadTopicsAndSubjects();
      // Deep link: select the requested topic; unknown or not-owned ids are ignored.
      if (selectedTopicId) {
        try {
          const topic = await getTopic(selectedTopicId);
          if (topic) openTopic(topic);
        } catch {
          // ignore invalid ids
        }
      }
      if (initialAction === "new") {
        startCreate(EMPTY_FORM);
        onActionConsumed?.();
      }
      setReady(true);
    };
    init();
  }, []);

  // Keep the workspace's selected topic in sync (after the deep link was applied).
  useEffect(() => {
    if (ready) onSelectedTopicIdChange(selectedTopic?._id ?? null);
  }, [ready, selectedTopic]);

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
    setSelectedTopic(topic);
    setSelectedSubject(null);
    setCreating(false);
    setFormData(toForm(topic));
    setFormKey((k) => k + 1);
  };

  const startCreate = (initial: TopicFormData) => {
    setSelectedTopic(null);
    setSelectedSubject(null);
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
    if (!confirm("Are you sure you want to delete this topic?")) return;
    clearMessages();
    const result = await deleteTopic(topicId);
    if (result.success) {
      setSuccess("Topic deleted successfully!");
      if (selectedTopic?._id === topicId) {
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
      if (selectedSubject?._id === subjectId) setSelectedSubject(null);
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

  const handleRailSelect = (value: string | null) => {
    if (!confirmDiscard()) return;
    setActiveSubjectFilter(value);
    if (value !== null && value !== "unassigned") {
      const subject = subjects.find((s) => s._id === value);
      if (subject) {
        setSelectedSubject(subject);
        setSelectedTopic(null);
        setCreating(false);
        setFormData(EMPTY_FORM);
      }
    } else {
      setSelectedSubject(null);
    }
  };

  const handleBreadcrumbSubject = (subjectId: string) => handleRailSelect(subjectId);

  const handleNewTopic = () => {
    if (!confirmDiscard()) return;
    const subjectId = activeSubjectFilter && activeSubjectFilter !== "unassigned" ? activeSubjectFilter : "";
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
  const activeLabel =
    activeSubjectFilter === null
      ? "All topics"
      : activeSubjectFilter === "unassigned"
      ? "Unassigned"
      : subjects.find((s) => s._id === activeSubjectFilter)?.title || "Topics";

  const actions = (
    <>
      {selectedTopicIds.size > 0 && (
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

  const showEditor = creating || (selectedTopic && !selectedSubject);

  return (
    <div className="min-h-[calc(100dvh-4rem)] bg-gray-50 dark:bg-gray-900">
      <TopicsHeader
        stats={stats}
        searchQuery={searchQuery}
        onSearchQueryChange={setSearchQuery}
        modeToggle={modeToggle}
        actions={actions}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[300px_minmax(0,1fr)] xl:h-[calc(100dvh-8rem)] xl:grid-cols-[300px_minmax(0,1fr)_320px] xl:grid-rows-[minmax(0,1fr)]">
        {/* Left: subjects and topic tree */}
        <aside
          aria-label="Subjects and topic tree"
          className="flex min-w-0 flex-col gap-4 border-b border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-3 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:border-b-0 lg:border-r xl:row-span-1 xl:overflow-y-auto"
        >
          <SubjectRail
            subjects={subjects}
            counts={counts}
            active={activeSubjectFilter}
            onSelect={handleRailSelect}
            onAddSubject={() => {
              setEditingSubject(null);
              setSubjectFormData(EMPTY_SUBJECT_FORM);
              setShowSubjectForm(true);
            }}
            showUnassigned={topics.some((t) => !t.subjectId)}
          />

          <section className="border-t border-gray-100 dark:border-gray-700 pt-3">
            <div className="mb-2 flex items-center justify-between gap-2 px-1">
              <h2 className="min-w-0 truncate text-xs font-semibold uppercase tracking-wider text-gray-600 dark:text-gray-400">
                {`${activeLabel} · ${filteredTopics.length}`}
              </h2>
              <div className="flex shrink-0 items-center gap-1">
                {filteredTopics.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSelectAll}
                    className={`min-h-11 rounded px-1.5 text-xs font-medium text-indigo-700 dark:text-indigo-300 hover:underline md:min-h-8 ${FOCUS_RING}`}
                  >
                    {allFilteredSelected ? "Deselect all" : "Select all"}
                  </button>
                )}
                <button
                  type="button"
                  aria-expanded={treeOpen}
                  aria-controls="topic-tree-panel"
                  onClick={() => setTreeOpen((o) => !o)}
                  className={`min-h-11 rounded px-1.5 text-xs font-medium text-gray-700 dark:text-gray-300 hover:underline lg:hidden ${FOCUS_RING}`}
                >
                  {treeOpen ? "Hide tree" : "Show tree"}
                </button>
              </div>
            </div>

            <div id="topic-tree-panel" className={treeOpen ? "block" : "hidden lg:block"}>
              {loading ? (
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
            </div>
          </section>
        </aside>

        {/* Centre: editor, subject panel or empty state */}
        <main className="min-w-0 p-3 md:p-5 lg:col-start-2 lg:row-start-1 xl:overflow-y-auto">
          {success && banner("success", success, () => setSuccess(null))}
          {error && banner("error", error, () => setError(null))}

          {selectedSubject && !creating ? (
            <SubjectPanel
              subject={selectedSubject}
              topics={topics}
              onEdit={() => handleEditSubject(selectedSubject)}
              onDelete={() => handleDeleteSubject(selectedSubject._id!)}
              onSelectTopic={handleTopicClick}
              onAddTopic={() => startCreate({ ...EMPTY_FORM, subjectId: selectedSubject._id! })}
            />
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
            />
          ) : (
            <div className={`${CARD} flex flex-col items-center justify-center px-6 py-20 text-center`}>
              <h2 className="mb-2 text-xl font-bold text-gray-900 dark:text-white">Select a Topic</h2>
              <p className="mb-6 max-w-md text-gray-600 dark:text-gray-400">
                Choose a topic from the sidebar to view and edit it, or create a new one to get started.
              </p>
              <button type="button" onClick={handleNewTopic} className={BTN_PRIMARY}>
                Create a topic
              </button>
            </div>
          )}
        </main>

        {/* Right: links, sub-topics, details */}
        <aside
          aria-label="Topic context"
          className="min-w-0 p-3 pt-0 md:p-5 md:pt-0 lg:col-start-2 lg:row-start-2 xl:col-start-3 xl:row-start-1 xl:overflow-y-auto xl:pt-5"
        >
          {selectedTopic && !creating && !selectedSubject ? (
            <ContextColumn
              topic={selectedTopic}
              topics={topics}
              subjects={subjects}
              onSelectTopic={handleTopicClick}
              onLink={handleLinkTopic}
              onUnlink={handleUnlinkTopic}
              onAddSubTopic={handleAddSubTopic}
              onDelete={() => handleDelete(selectedTopic._id!)}
            />
          ) : (
            <p className="hidden text-sm text-gray-600 dark:text-gray-400 xl:block">
              Links, sub-topics and details appear here when a topic is open.
            </p>
          )}
        </aside>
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
