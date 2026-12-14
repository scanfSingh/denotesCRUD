import type { SharedTopic, Subject, Task, Topic } from "@/app/actions";
import type { JobReadyView } from "@/lib/jobReady/types";
import type { ReadinessView } from "@/lib/jobReady/readiness";
import type { ProgressView } from "@/lib/interview/progress";
import type { DailyPracticeView } from "@/types/dailyPractice";
import type { MyLearningPlan } from "@/app/interview-learning-plan-actions";

/** Which home sources the client wants loaded (derived from feature flags). */
export interface HomeDashboardRequest {
  topics: boolean;
  tasks: boolean;
  shared: boolean;
  interview: boolean;
  jobReady: boolean;
  readiness: boolean;
  dailyPractice: boolean;
  interviewProgress: boolean;
  learningPlan: boolean;
}

/** "idle" = not requested (flag off); "error" = that loader failed. */
export type SectionResult<T> =
  | { status: "idle" }
  | { status: "ready"; data: T }
  | { status: "error" };

export interface HomeDashboardResult {
  topics: SectionResult<Topic[]>;
  subjects: SectionResult<Subject[]>;
  tasks: SectionResult<Task[]>;
  shared: SectionResult<SharedTopic[]>;
  interview: SectionResult<ProgressView["trend"]>;
  jobReady: SectionResult<JobReadyView>;
  readiness: SectionResult<ReadinessView>;
  dailyPractice: SectionResult<DailyPracticeView | null>;
  interviewProgress: SectionResult<ProgressView>;
  learningPlan: SectionResult<MyLearningPlan>;
}
