import type { InterviewFailure } from "@/types/interview";
import { MESSAGES } from "@/lib/interview/messages";
import { liveNoticeFor } from "../liveNotice";

const at = (questionOpen: boolean, timeUp: boolean) => ({ questionOpen, timeUp });
const OPEN = at(true, false);
const SAVED = at(false, false);
const LATE = at(true, true);
const f = (code: InterviewFailure["code"], stage?: InterviewFailure["stage"]): InterviewFailure => ({
  success: false,
  error: `text ${code}`,
  code,
  ...(stage ? { stage } : {}),
});

it.each([
  ["AI_LIMIT_REACHED", "question", SAVED, "hidden", ["feedback"]],
  ["AI_BUDGET_REACHED", "question", SAVED, "hidden", ["setup"]],
  ["QUESTION_FAILED", "question", SAVED, "hidden", ["retry-question", "feedback"]],
  ["MOVED_ON", undefined, OPEN, "open", []],
  ["ANSWER_BLOCKED_BY_SCORING", undefined, OPEN, "open", []],
  ["EMPTY_ANSWER", undefined, OPEN, "open", []],
  ["ANSWER_TOO_LONG", undefined, OPEN, "open", []],
  ["ANSWER_TOO_LONG", undefined, LATE, "open", []],
  ["AI_LIMIT_REACHED", "retry", OPEN, "open", []],
  ["AI_BUDGET_REACHED", "retry", OPEN, "open", []],
  ["RETRY_FAILED", undefined, OPEN, "open", []],
  ["ANSWER_NOT_SAVED", undefined, OPEN, "open", []],
  ["ALREADY_FINISHED", undefined, OPEN, "no-submit", ["open-report", "setup"]],
  ["SCORING_IN_PROGRESS", "scoring", OPEN, "hidden", ["retry-scoring"]],
  ["SCORING_IN_PROGRESS", "scoring", LATE, "hidden", ["retry-scoring", "setup"]],
  ["SCORING_FAILED", "scoring", OPEN, "open", ["retry-scoring"]],
  ["SCORING_FAILED", "scoring", SAVED, "hidden", ["retry-scoring", "setup"]],
  ["SCORING_FAILED", "scoring", LATE, "hidden", ["retry-scoring", "setup"]],
  ["AI_LIMIT_REACHED", "scoring", OPEN, "open", []],
  ["AI_LIMIT_REACHED", "scoring", LATE, "hidden", ["setup"]],
  ["AI_BUDGET_REACHED", "scoring", OPEN, "open", []],
  ["AI_BUDGET_REACHED", "scoring", SAVED, "hidden", ["setup"]],
  ["CLOSE_FAILED", "scoring", OPEN, "open", ["retry-scoring"]],
  ["CLOSE_FAILED", "scoring", LATE, "hidden", ["retry-scoring", "setup"]],
  ["NOT_FOUND", "scoring", OPEN, "open", []],
  ["UNAUTHORIZED", undefined, OPEN, "open", []],
  ["UNAUTHORIZED", undefined, LATE, "hidden", ["setup"]],
] as const)("%s (%s) %o gives form %s with %j", (code, stage, state, form, actions) => {
  expect(liveNoticeFor(f(code, stage), state)).toEqual({ message: `text ${code}`, form, actions });
});

it("offers both ways on for a question that another request is fetching", () => {
  const pending: InterviewFailure = {
    success: false,
    code: "QUESTION_FAILED",
    error: MESSAGES.questionPending,
    stage: "question",
    answerSaved: true,
    answeredCount: 2,
  };
  expect(liveNoticeFor(pending, SAVED)).toEqual({
    message: MESSAGES.questionPending,
    form: "hidden",
    actions: ["retry-question", "feedback"],
  });
});
