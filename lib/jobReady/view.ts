import { interviewConfig } from "@/lib/interview/config";
import { getUserResume } from "@/lib/interview/resumeStore";
import { featureFlags } from "@/lib/featureFlags";
import { getState } from "./stateStore";
import { DISABLED_VIEW, type JobReadyStateDoc, type JobReadyView } from "./types";

export { DISABLED_VIEW };

export function isJobReadyEnabled(): boolean {
  return featureFlags.jobReady.cvOnboarding && featureFlags.topics.enabled;
}

export function isAiConfigured(): boolean {
  return Boolean(interviewConfig.gemini.apiKey || interviewConfig.groq.apiKey);
}

/** Pure: builds the client-safe view from stored documents. */
export function buildView(
  resume: { resumeFileName: string; updatedAt: Date } | null,
  state: JobReadyStateDoc | null
): JobReadyView {
  const gen = state?.generation;
  const counted = gen ? gen.items.filter((i) => i.status !== "skipped") : [];
  return {
    enabled: true,
    aiConfigured: isAiConfigured(),
    hasCv: Boolean(resume),
    ...(resume
      ? { fileName: resume.resumeFileName, updatedAt: resume.updatedAt.toISOString() }
      : {}),
    dismissed: Boolean(state?.cvPromptDismissedAt),
    skippedCount: state?.dismissedCvKeys?.length ?? 0,
    generation: gen
      ? {
          status: gen.status,
          done: counted.filter((i) => i.status === "done").length,
          total: counted.length,
          failed: counted.filter((i) => i.status === "failed").length,
        }
      : null,
    feedbackAppend: state?.interviewFeedbackAppend !== false,
    ...(gen?.subjectId ? { cvSubjectId: gen.subjectId } : {}),
  };
}

export async function loadJobReadyView(userId: string): Promise<JobReadyView> {
  const [resume, state] = await Promise.all([getUserResume(userId), getState(userId)]);
  return buildView(resume, state);
}
