"use client";

import { useFeatureFlags } from "../FeatureFlagsProvider";
import InterviewProgressWidget from "../InterviewProgressWidget";
import ContinueList from "./ContinueList";
import DailyPracticeCard from "./DailyPracticeCard";
import GreetingRow from "./GreetingRow";
import JobMatchCard from "./JobMatchCard";
import JobReadyCard from "./JobReadyCard";
import OpenTasksCard from "./OpenTasksCard";
import SharedWithYou from "./SharedWithYou";
import StatTiles from "./StatTiles";
import { useHomeData } from "./useHomeData";

/**
 * Signed-in dashboard. Desktop: tiles on top, then a main column
 * (Daily practice, Continue, Shared) and a 360px side column (Open tasks, Interview
 * progress). Phone: one column ordered Daily practice, Continue, Tasks, Interview, Shared;
 * the column wrappers use `contents` so `order-*` can interleave them.
 */
export default function SignedInHome({ name }: { name?: string | null }) {
  const flags = useFeatureFlags();
  const interviewOn = Boolean(flags.interview?.enabled);
  const showWidget = interviewOn && Boolean(flags.interview?.homeProgress);

  const showDailyPractice = Boolean(flags.dailyPractice?.enabled);

  const showJobReady = Boolean(flags.jobReady?.cvOnboarding) && Boolean(flags.topics?.enabled);

  const showReadiness =
    showJobReady &&
    interviewOn &&
    Boolean(flags.interview?.progressTracking) &&
    Boolean(flags.jobReady?.readinessSummary);

  const verdictOn =
    interviewOn && Boolean(flags.interview?.progressTracking) && Boolean(flags.interview?.jobReadyVerdict);

  const {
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
  } = useHomeData({
    enabled: {
      topics: Boolean(flags.topics?.enabled),
      tasks: Boolean(flags.notes?.tasks),
      shared: Boolean(flags.social?.sharedTopics),
      interview: interviewOn && Boolean(flags.interview?.progressTracking),
      jobReady: showJobReady,
      readiness: showReadiness,
      dailyPractice: showDailyPractice,
      interviewProgress: showWidget && Boolean(flags.interview?.progressTracking),
      learningPlan: showWidget && Boolean(flags.interview?.learningPlan),
    },
  });

  // The summary lists what to revise, so the widget drops its own chips.
  const summaryShown =
    showReadiness &&
    jobReady.data.generation?.status === "done" &&
    readiness.status === "ready" &&
    readiness.data.enabled &&
    readiness.data.totalCvTopics > 0;

  return (
    <main className="relative z-10 mx-auto flex w-full max-w-[1360px] flex-col gap-6 px-4 py-6 sm:px-8 sm:pt-8 sm:pb-12">
      <GreetingRow name={name} />

      {showJobReady && (
        <JobReadyCard
          source={{ status: jobReady.status, data: jobReady.data }}
          setView={setJobReady}
          readiness={showReadiness ? readiness : undefined}
          verdict={verdictOn ? { status: interview.status, trend: interview.data, reload: interview.reload } : undefined}
          onTopicsChanged={reloadTopics}
        />
      )}

      <JobMatchCard />

      <StatTiles
        topics={topics}
        subjects={subjects}
        tasks={tasks}
        shared={shared}
        interview={{ status: interview.status, data: interview.data }}
      />

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:items-start">
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
          {showDailyPractice && (
            <div className="order-1 min-w-0">
              <DailyPracticeCard
                source={{ status: dailyPractice.status, data: dailyPractice.data, setData: setDailyPractice }}
              />
            </div>
          )}
          <div className="order-2 min-w-0">
            <ContinueList topics={topics} subjects={subjects} onRetry={reloadTopics} />
          </div>
          <div className="order-5 min-w-0">
            <SharedWithYou shared={shared} onRetry={shared.reload} />
          </div>
        </div>
        <div className="contents lg:flex lg:min-w-0 lg:flex-col lg:gap-6">
          <div className="order-3 min-w-0">
            <OpenTasksCard tasks={tasks} setTasks={setTasks} onRetry={tasks.reload} />
          </div>
          {showWidget && (
            <div className="order-4 min-w-0">
              <InterviewProgressWidget
                hideRevise={summaryShown}
                verdictElsewhere={summaryShown}
                sources={{ progress: interviewProgress, plan: learningPlan }}
              />
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
