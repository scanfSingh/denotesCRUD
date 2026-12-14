import type { SharedTopic, Subject, Task, Topic } from "@/app/actions";
import type { JobReadyView } from "@/lib/jobReady/types";
import type { ReadinessView } from "@/lib/jobReady/readiness";
import type { ProgressView } from "@/lib/interview/progress";

/** Which home sources the client wants loaded (derived from feature flags). */
export interface HomeDashboardRequest {
  topics: boolean;
  tasks: boolean;
  shared: boolean;
  interview: boolean;
  jobReady: boolean;
  readiness: boolean;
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
}
