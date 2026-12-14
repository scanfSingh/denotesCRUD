"use server";

import { getSharedTopics, getSubjects, getTasks, getTopics } from "@/app/actions";
import { getTodayPractice } from "@/app/daily-practice-actions";
import { getMyInterviewProgress } from "@/app/interview-progress-actions";
import { getMyLearningPlan } from "@/app/interview-learning-plan-actions";
import { getJobReadyState, getReadinessSummary } from "@/app/job-ready-actions";
import type { JobReadyView } from "@/lib/jobReady/types";
import type { ReadinessView } from "@/lib/jobReady/readiness";
import type { HomeDashboardRequest, HomeDashboardResult, SectionResult } from "@/types/homeDashboard";

const IDLE = { status: "idle" } as const;

/** Runs one loader; a rejection becomes an error for that section only. */
async function section<T>(wanted: boolean, load: () => Promise<T>): Promise<SectionResult<T>> {
  if (!wanted) return IDLE;
  const [settled] = await Promise.allSettled([load()]);
  return settled.status === "fulfilled" ? { status: "ready", data: settled.value } : { status: "error" };
}

/**
 * One round trip for the whole signed-in home: runs every requested loader
 * concurrently. Each loader does its own session and feature-flag checks, so
 * a tampered request cannot enable a disabled feature or read other users' data.
 * Readiness is only computed once job-ready generation is "done".
 */
export async function getHomeDashboard(request: HomeDashboardRequest): Promise<HomeDashboardResult> {
  const jobReadyLoad = request.jobReady || request.readiness ? getJobReadyState() : null;
  // Avoid an unhandled rejection if nobody awaits it (readiness-only path).
  jobReadyLoad?.catch(() => undefined);

  // One progress read feeds both the trend and the widget's full view.
  const progressLoad = request.interview || request.interviewProgress ? getMyInterviewProgress() : null;
  progressLoad?.catch(() => undefined);

  const [topics, subjects, tasks, shared, interview, jobReady, readiness, dailyPractice, interviewProgress, learningPlan] =
    await Promise.all([
      section(request.topics, getTopics),
      // Subjects only decorate topics: a failure must not break the topic list.
      section(request.topics, getSubjects),
      section(request.tasks, getTasks),
      section(request.shared, getSharedTopics),
      section(request.interview, async () => (await progressLoad!)?.trend ?? []),
      section(request.jobReady, () => jobReadyLoad!),
      readinessSection(request.readiness, jobReadyLoad),
      section(request.dailyPractice, getTodayPractice),
      section(request.interviewProgress, () => progressLoad!),
      section(request.learningPlan, getMyLearningPlan),
    ]);

  return { topics, subjects, tasks, shared, interview, jobReady, readiness, dailyPractice, interviewProgress, learningPlan };
}

/** Idle unless job-ready generation is done (or if job-ready itself failed). */
async function readinessSection(
  wanted: boolean,
  jobReadyLoad: Promise<JobReadyView> | null
): Promise<SectionResult<ReadinessView>> {
  if (!wanted || !jobReadyLoad) return IDLE;
  let view: JobReadyView;
  try {
    view = await jobReadyLoad;
  } catch {
    return IDLE;
  }
  if (view.generation?.status !== "done") return IDLE;
  return section(true, getReadinessSummary);
}
