import type { InterviewFailure } from "@/types/interview";

export type NoticeAction = "retry-question" | "feedback" | "retry-scoring" | "open-report" | "setup";

export interface LiveNotice {
  message: string;
  /** "no-submit" keeps the typed text visible but can't send it. */
  form: "open" | "no-submit" | "hidden";
  actions: NoticeAction[];
}

/** What the live page shows for a refused or failed request. */
export function liveNoticeFor(
  failure: InterviewFailure,
  { questionOpen, timeUp }: { questionOpen: boolean; timeUp: boolean }
): LiveNotice {
  const message = failure.error;
  const canAnswer = questionOpen && !timeUp;
  const notice = (form: LiveNotice["form"], ...actions: NoticeAction[]): LiveNotice => ({ message, form, actions });
  // After the last chance to answer, the page always offers a way out.
  const unlessBlocked = (...actions: NoticeAction[]) =>
    canAnswer ? notice("open", ...actions) : notice("hidden", ...actions, "setup");

  switch (failure.code) {
    case "ALREADY_FINISHED":
      return notice("no-submit", "open-report", "setup");
    case "QUESTION_FAILED":
      return notice("hidden", "retry-question", "feedback");
    case "AI_LIMIT_REACHED":
    case "AI_BUDGET_REACHED":
      if (failure.stage === "question") {
        return notice("hidden", failure.code === "AI_LIMIT_REACHED" ? "feedback" : "setup");
      }
      return failure.stage === "scoring" ? unlessBlocked() : notice("open");
    case "SCORING_IN_PROGRESS":
      return canAnswer ? notice("hidden", "retry-scoring") : notice("hidden", "retry-scoring", "setup");
    case "SCORING_FAILED":
    case "CLOSE_FAILED":
      return unlessBlocked("retry-scoring");
    case "MOVED_ON":
    case "ANSWER_BLOCKED_BY_SCORING":
    case "EMPTY_ANSWER":
    case "ANSWER_TOO_LONG":
      return notice("open");
    default:
      return unlessBlocked();
  }
}
