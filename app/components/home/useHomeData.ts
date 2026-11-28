"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import {
  getSharedTopics,
  getSubjects,
  getTasks,
  getTopics,
  type SharedTopic,
  type Subject,
  type Task,
  type Topic,
} from "@/app/actions";
import { getMyInterviewProgress } from "@/app/interview-progress-actions";
import { DISABLED_VIEW, type JobReadyView } from "@/lib/jobReady/types";
import { DISABLED_READINESS, type ReadinessView } from "@/lib/jobReady/readiness";
import type { ProgressView } from "@/lib/interview/progress";

/** "idle" = source skipped because its feature flag is off (never fetched). */
export type SourceStatus = "idle" | "loading" | "ready" | "error";

export interface Source<T> {
  status: SourceStatus;
  data: T;
  reload: () => void;
}

export interface HomeSources {
  enabled: {
    topics: boolean;
    tasks: boolean;
    shared: boolean;
    interview: boolean;
    jobReady?: boolean;
    /** "How job-ready am I?" summary; only fetched once the CV topics exist. */
    readiness?: boolean;
  };
}

function useSource<T>(
  enabled: boolean,
  fetcher: () => Promise<T>,
  empty: T
): [Source<T>, Dispatch<SetStateAction<T>>] {
  const [status, setStatus] = useState<SourceStatus>(enabled ? "loading" : "idle");
  const [data, setData] = useState<T>(empty);
  const [attempt, setAttempt] = useState(0);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;

  useEffect(() => {
    if (!enabled) {
      setStatus("idle");
      return;
    }
    let cancelled = false;
    setStatus("loading");
    fetcherRef
      .current()
      .then((value) => {
        if (cancelled) return;
        setData(value ?? empty);
        setStatus("ready");
      })
      .catch(() => {
        if (!cancelled) setStatus("error");
      });
    return () => {
      cancelled = true;
    };
    // `empty` is a stable constant per call site
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, attempt]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);
  return [{ status, data, reload }, setData];
}

const NO_TOPICS: Topic[] = [];
const NO_SUBJECTS: Subject[] = [];
const NO_TASKS: Task[] = [];
const NO_SHARES: SharedTopic[] = [];
const NO_TREND: ProgressView["trend"] = [];

/**
 * Loads each dashboard data source independently so one failure only
 * degrades its own section/tile. Sources whose flag is off are not fetched.
 */
export function useHomeData({ enabled }: HomeSources) {
  const [topics] = useSource(enabled.topics, getTopics, NO_TOPICS);
  // Subjects only decorate topics: a failure must not break the topic list.
  const [subjects] = useSource(enabled.topics, getSubjects, NO_SUBJECTS);
  const [tasks, setTasks] = useSource(enabled.tasks, getTasks, NO_TASKS);
  const [shared] = useSource(enabled.shared, getSharedTopics, NO_SHARES);
  const [interview] = useSource(
    enabled.interview,
    async () => (await getMyInterviewProgress())?.trend ?? NO_TREND,
    NO_TREND
  );

  // The CV card is optional: its failure must never affect the rest of home.
  const [jobReady, setJobReady] = useSource<JobReadyView>(
    Boolean(enabled.jobReady),
    // Loaded on demand so home only pulls the action module in when the card is on.
    () => import("@/app/job-ready-actions").then((mod) => mod.getJobReadyState()),
    DISABLED_VIEW
  );

  // Fetched only when the flags allow it and the CV topics are done.
  const [readiness] = useSource<ReadinessView>(
    Boolean(enabled.readiness) && jobReady.status === "ready" && jobReady.data.generation?.status === "done",
    () => import("@/app/job-ready-actions").then((mod) => mod.getReadinessSummary()),
    DISABLED_READINESS
  );

  const reloadTopics = useCallback(() => {
    topics.reload();
    subjects.reload();
  }, [topics, subjects]);

  return { topics, subjects, tasks, setTasks, shared, interview, jobReady, setJobReady, readiness, reloadTopics };
}
