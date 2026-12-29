"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { getHomeDashboard } from "@/app/home-actions";
import type { SectionResult } from "@/types/homeDashboard";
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
import { getMyLearningPlan, type MyLearningPlan } from "@/app/interview-learning-plan-actions";
import { getTodayPractice } from "@/app/daily-practice-actions";
import type { DailyPracticeView } from "@/types/dailyPractice";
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
    /** Daily practice card (`dailyPractice.enabled`). */
    dailyPractice?: boolean;
    /** Interview widget score/trend data. */
    interviewProgress?: boolean;
    /** Interview widget learning plan. */
    learningPlan?: boolean;
  };
}

/** A readiness reload without an answer shows its error and Retry after this long. */
export const READINESS_TIMEOUT_MS = 15_000;

/**
 * One section's state. Fed by the aggregated dashboard call; `reload`
 * re-fetches just this section with its own fetcher. With `reloadTimeoutMs`
 * a slow reload becomes "error"; its late answer still replaces that.
 */
function useSection<T>(
  enabled: boolean,
  fetcher: () => Promise<T>,
  empty: T,
  reloadTimeoutMs?: number
): [Source<T> & { apply: (r: SectionResult<T>) => void; fail: () => void }, Dispatch<SetStateAction<T>>] {
  const [status, setStatus] = useState<SourceStatus>(enabled ? "loading" : "idle");
  const [data, setData] = useState<T>(empty);
  const fetcherRef = useRef(fetcher);
  fetcherRef.current = fetcher;
  const runRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  const apply = useCallback(
    (r: SectionResult<T>) => {
      runRef.current++;
      if (r.status === "ready") {
        setData(r.data ?? empty);
        setStatus("ready");
      } else {
        setStatus(r.status);
      }
    },
    // `empty` is a stable constant per call site
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );
  const fail = useCallback(() => {
    runRef.current++;
    setStatus("error");
  }, []);

  const reload = useCallback(() => {
    const run = ++runRef.current;
    setStatus("loading");
    clearTimeout(timerRef.current);
    if (reloadTimeoutMs !== undefined) {
      timerRef.current = setTimeout(() => {
        if (run === runRef.current) setStatus("error");
      }, reloadTimeoutMs);
    }
    fetcherRef
      .current()
      .then((value) => {
        if (run !== runRef.current) return;
        clearTimeout(timerRef.current);
        setData(value ?? empty);
        setStatus("ready");
      })
      .catch(() => {
        if (run !== runRef.current) return;
        clearTimeout(timerRef.current);
        setStatus("error");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return [{ status, data, reload, apply, fail }, setData];
}

const NO_TOPICS: Topic[] = [];
const NO_SUBJECTS: Subject[] = [];
const NO_TASKS: Task[] = [];
const NO_SHARES: SharedTopic[] = [];
const NO_TREND: ProgressView["trend"] = [];

/**
 * Loads every dashboard source with one server round trip. Each section
 * still has its own status so one failure only degrades its own section/tile,
 * and sources whose flag is off are not requested.
 */
export function useHomeData({ enabled }: HomeSources) {
  const [topics] = useSection(enabled.topics, getTopics, NO_TOPICS);
  // Subjects only decorate topics: a failure must not break the topic list.
  const [subjects] = useSection(enabled.topics, getSubjects, NO_SUBJECTS);
  const [tasks, setTasks] = useSection(enabled.tasks, getTasks, NO_TASKS);
  const [shared] = useSection(enabled.shared, getSharedTopics, NO_SHARES);
  const [interview] = useSection(
    enabled.interview,
    async () => (await getMyInterviewProgress())?.trend ?? NO_TREND,
    NO_TREND
  );
  // The CV card is optional: its failure must never affect the rest of home.
  const [jobReady, setJobReady] = useSection<JobReadyView>(
    Boolean(enabled.jobReady),
    // Loaded on demand so home only pulls the action module in when the card is on.
    () => import("@/app/job-ready-actions").then((mod) => mod.getJobReadyState()),
    DISABLED_VIEW
  );
  const [readiness] = useSection<ReadinessView>(
    Boolean(enabled.readiness),
    () => import("@/app/job-ready-actions").then((mod) => mod.getReadinessSummary()),
    DISABLED_READINESS,
    READINESS_TIMEOUT_MS
  );

  const [dailyPractice, setDailyPractice] = useSection<DailyPracticeView | null>(
    Boolean(enabled.dailyPractice),
    getTodayPractice,
    null
  );
  const [interviewProgress] = useSection<ProgressView | null>(
    Boolean(enabled.interviewProgress),
    getMyInterviewProgress,
    null
  );
  const [learningPlan] = useSection<MyLearningPlan | null>(Boolean(enabled.learningPlan), getMyLearningPlan, null);

  // Latest section handles, so the single effect never goes stale.
  const sections = {
    topics,
    subjects,
    tasks,
    shared,
    interview,
    jobReady,
    readiness,
    dailyPractice,
    interviewProgress,
    learningPlan,
  };
  const sectionsRef = useRef(sections);
  sectionsRef.current = sections;

  const { jobReady: jr, readiness: rd, dailyPractice: dp, interviewProgress: ip, learningPlan: lp } = enabled;
  useEffect(() => {
    const request = {
      topics: enabled.topics,
      tasks: enabled.tasks,
      shared: enabled.shared,
      interview: enabled.interview,
      jobReady: Boolean(jr),
      readiness: Boolean(rd),
      dailyPractice: Boolean(dp),
      interviewProgress: Boolean(ip),
      learningPlan: Boolean(lp),
    };
    const s = sectionsRef.current;
    const keys = Object.keys(request) as (keyof typeof request)[];
    if (!keys.some((k) => request[k])) {
      Object.values(s).forEach((x) => x.apply({ status: "idle" }));
      return;
    }
    let cancelled = false;
    getHomeDashboard(request)
      .then((res) => {
        if (cancelled) return;
        s.topics.apply(res.topics);
        s.subjects.apply(res.subjects);
        s.tasks.apply(res.tasks);
        s.shared.apply(res.shared);
        s.interview.apply(res.interview);
        s.jobReady.apply(res.jobReady);
        s.readiness.apply(res.readiness);
        s.dailyPractice.apply(res.dailyPractice);
        s.interviewProgress.apply(res.interviewProgress);
        s.learningPlan.apply(res.learningPlan);
      })
      .catch(() => {
        if (cancelled) return;
        // Whole-call transport failure: every requested section errors.
        if (request.topics) {
          s.topics.fail();
          s.subjects.fail();
        }
        if (request.tasks) s.tasks.fail();
        if (request.shared) s.shared.fail();
        if (request.interview) s.interview.fail();
        if (request.jobReady) s.jobReady.fail();
        if (request.readiness) s.readiness.fail();
        if (request.dailyPractice) s.dailyPractice.fail();
        if (request.interviewProgress) s.interviewProgress.fail();
        if (request.learningPlan) s.learningPlan.fail();
      });
    return () => {
      cancelled = true;
    };
  }, [enabled.topics, enabled.tasks, enabled.shared, enabled.interview, jr, rd, dp, ip, lp]);

  const reloadTopics = useCallback(() => {
    topics.reload();
    subjects.reload();
  }, [topics, subjects]);

  return {
    topics,
    subjects,
    tasks,
    setTasks,
    shared,
    interview,
    jobReady,
    setJobReady,
    readiness,
    dailyPractice,
    setDailyPractice,
    interviewProgress,
    learningPlan,
    reloadTopics,
  };
}
