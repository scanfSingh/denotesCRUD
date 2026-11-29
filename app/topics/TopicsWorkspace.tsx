"use client";

import { useEffect, useRef, useState } from "react";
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
import { SHARED_FILTER } from "@/lib/topics/shared";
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
  const sharedEnabled = featureFlags.social.sharedTopics;

  const urlMode = searchParams.get("mode");
  const actionParam = searchParams.get("action");

  // null until the mode is resolved (localStorage is only readable on the client).
  const [mode, setMode] = useState<TopicsMode | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeSubjectFilter, setActiveSubjectFilter] = useState<string | null>(() =>
    sharedEnabled && searchParams.get("shared") === "1" ? SHARED_FILTER : null
  );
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
    // Keep a selected shared topic in the URL so the link stays shareable across mode changes.
    if (activeSubjectFilter === SHARED_FILTER) {
      params.set("shared", "1");
      if (!topicId && selectedTopicId) params.set("topicId", selectedTopicId);
    } else {
      params.delete("shared");
    }
    params.delete("action");
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  // Mirror the Shared source in the URL (`shared=1`); dropped for every other source.
  const firstFilterRender = useRef(true);
  useEffect(() => {
    if (firstFilterRender.current) {
      firstFilterRender.current = false;
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    const hasShared = params.get("shared") === "1";
    const wantsShared = activeSubjectFilter === SHARED_FILTER;
    if (hasShared === wantsShared) return;
    if (wantsShared) params.set("shared", "1");
    else params.delete("shared");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [activeSubjectFilter]);

  const modeToggle = viewEnabled ? (
    <TopicsModeToggle mode={mode ?? "edit"} onChange={(next) => changeMode(next)} />
  ) : null;

  return (
    <ProtectedRoute>
      <Navigation />
      {mode === null ? (
        <div className="min-h-screen flex items-center justify-center" data-testid="topics-mode-loading">
          <div className="w-8 h-8 border-2 border-indigo-200 border-t-indigo-600 rounded-full animate-spin" />
        </div>
      ) : (
        <>
          {mode === "view" ? (
            <TopicsReadView
              searchQuery={searchQuery}
              onSearchQueryChange={setSearchQuery}
              activeSubjectFilter={activeSubjectFilter}
              onActiveSubjectFilterChange={setActiveSubjectFilter}
              selectedTopicId={selectedTopicId}
              onSelectedTopicIdChange={setSelectedTopicId}
              onRequestEdit={(id) => changeMode("edit", id)}
              modeToggle={modeToggle}
              sharedEnabled={sharedEnabled}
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
              modeToggle={modeToggle}
              sharedEnabled={sharedEnabled}
            />
          )}
        </>
      )}
    </ProtectedRoute>
  );
}
