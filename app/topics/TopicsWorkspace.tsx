"use client";

import { useEffect, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import ProtectedRoute from "../components/ProtectedRoute";
import Navigation from "../components/Navigation";
import { featureFlags } from "@/lib/featureFlags";
import {
  TOPICS_MODE_STORAGE_KEY,
  parseMode,
  resolveMode,
  type TopicsMode,
} from "@/lib/topics/mode";
import TopicsModeToggle from "./TopicsModeToggle";
import TopicsEditView from "./TopicsEditView";
import TopicsReadView from "./TopicsReadView";

function readStoredMode(): string | null {
  try {
    return window.localStorage.getItem(TOPICS_MODE_STORAGE_KEY);
  } catch {
    return null;
  }
}

function writeStoredMode(mode: TopicsMode) {
  try {
    window.localStorage.setItem(TOPICS_MODE_STORAGE_KEY, mode);
  } catch {
    // storage unavailable; the URL still carries the mode
  }
}

export default function TopicsWorkspace() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const viewEnabled = featureFlags.topics.viewPage;

  const urlMode = searchParams.get("mode");
  const actionParam = searchParams.get("action");

  // null until the mode is resolved (localStorage is only readable on the client).
  const [mode, setMode] = useState<TopicsMode | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSubjectFilter, setActiveSubjectFilter] = useState<string | null>(null);
  const [selectedTopicId, setSelectedTopicId] = useState<string | null>(
    () => searchParams.get("topicId") || null
  );
  const [pendingAction, setPendingAction] = useState<"new" | null>(
    actionParam === "new" ? "new" : null
  );

  useEffect(() => {
    if (actionParam === "new") {
      setMode("edit");
      return;
    }
    setMode(resolveMode({ urlMode, stored: readStoredMode(), viewEnabled }));
  }, [urlMode, actionParam, viewEnabled]);

  const changeMode = (next: TopicsMode, topicId?: string) => {
    const target = viewEnabled ? next : "edit";
    setMode(target);
    writeStoredMode(target);
    if (topicId) setSelectedTopicId(topicId);
    const params = new URLSearchParams(searchParams.toString());
    params.set("mode", target);
    if (topicId) params.set("topicId", topicId);
    params.delete("action");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  return (
    <ProtectedRoute>
      <Navigation />
      {mode === null ? (
        <div className="min-h-screen flex items-center justify-center" data-testid="topics-mode-loading">
          <div className="w-8 h-8 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {viewEnabled && (
            <div className="bg-white dark:bg-gray-800 border-b border-gray-200 dark:border-gray-700 sticky top-0 z-50">
              <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2">
                <TopicsModeToggle mode={mode} onChange={(next) => changeMode(next)} />
              </div>
            </div>
          )}
          {mode === "view" ? (
            <TopicsReadView
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              activeSubjectFilter={activeSubjectFilter}
              onActiveSubjectFilterChange={setActiveSubjectFilter}
              selectedTopicId={selectedTopicId}
              onSelectedTopicIdChange={setSelectedTopicId}
              onRequestEdit={(id) => changeMode("edit", id)}
            />
          ) : (
            <TopicsEditView
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              activeSubjectFilter={activeSubjectFilter}
              onActiveSubjectFilterChange={setActiveSubjectFilter}
              selectedTopicId={selectedTopicId}
              onSelectedTopicIdChange={setSelectedTopicId}
              initialAction={pendingAction}
              onActionConsumed={() => setPendingAction(null)}
            />
          )}
        </>
      )}
    </ProtectedRoute>
  );
}
