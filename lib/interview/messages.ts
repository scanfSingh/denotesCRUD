/** Every text about continuing, ending, scoring and saving an interview. Pure, safe in client code. */

import { MAX_ROLE_CHARS, MAX_SKILLS_CHARS } from "./setupPrefill";
import type { AnswerShortfall } from "./sessionView";

/** Longest interview answer or practice retry, in characters after trimming. */
export const MAX_ANSWER_CHARS = 10_000;
/** The answer box shows its counter from this length. */
export const ANSWER_COUNTER_FROM = 9_000;

const chars = (n: number) => n.toLocaleString("en-US");

const count = (n: number) => `${n} ${n === 1 ? "answer" : "answers"}`;

/** "1 May": the day a monthly cap ends. */
const resetDay = (resetsAt: Date) =>
  `1 ${new Intl.DateTimeFormat("en-GB", { month: "long", timeZone: "UTC" }).format(resetsAt)}`;

const DAILY_LIMIT = "You've reached today's limit for mock interviews.";
const PAUSED = "AI features are paused for the rest of the month.";
const KEPT = "Your earlier answer and feedback are kept.";

export function feedbackButtonLabel(n: number): string {
  return `Get feedback on your ${count(n)}`;
}

/** Rounded down, so it never promises more time than there is. */
export function continueLabel(leftMs: number): string {
  const left = leftMs < 60_000 ? "less than 1" : Math.floor(leftMs / 60_000);
  return `Continue (${left} min left)`;
}

export function timeUpForInterview(n: number): string {
  const next =
    n === 0 ? "There are no saved answers, so you can close it." : `You can get feedback on your ${count(n)}.`;
  return `Time is up for this interview. ${next}`;
}

export function noMoreQuestions(n: number): string {
  return `There are no more questions in this interview. You can get feedback on your ${count(n)}.`;
}

export function answersSaved(n?: number): string {
  return n === undefined ? "Your answers are saved." : `Your ${count(n)} ${n === 1 ? "is" : "are"} saved.`;
}

export function questionLimit(): string {
  return "Your answer is saved. You've reached today's limit for mock interviews, so there are no more questions today.";
}

export function questionBudget(n: number, resetsAt: Date): string {
  return `Your answer is saved. ${PAUSED} You can get feedback on your ${count(n)} after ${resetDay(resetsAt)}.`;
}

export function questionFailed(): string {
  return "Your answer is saved, but the next question didn't arrive.";
}

export function scoringFailed(n?: number): string {
  return `We couldn't prepare your feedback just now. ${answersSaved(n)} Please try again in a few minutes.`;
}

export function scoringFailedAfterFree(n: number): string {
  return `We couldn't prepare your feedback after 3 tries. ${answersSaved(n)} You can try again; each new try counts towards today's mock interview limit.`;
}

export function scoringLimit(n: number): string {
  return `${answersSaved(n)} ${DAILY_LIMIT} Try again after 00:00 UTC.`;
}

export function scoringBudget(n: number, resetsAt: Date): string {
  return `${answersSaved(n)} ${PAUSED} Try again after ${resetDay(resetsAt)}.`;
}

export function retryLimit(): string {
  return `${KEPT} ${DAILY_LIMIT} Try again after 00:00 UTC.`;
}

export function retryBudget(resetsAt: Date): string {
  return `${KEPT} ${PAUSED} Try again after ${resetDay(resetsAt)}.`;
}

export function answerTooLong(n: number): string {
  return `Your answer is too long: ${chars(n)} characters. The limit is ${chars(MAX_ANSWER_CHARS)}. Shorten it and send it again. Your text is still in the box.`;
}

export function answerCounter(n: number): string {
  return `${chars(n)} of ${chars(MAX_ANSWER_CHARS)} characters`;
}

export function minAnswersRule(min: number): string {
  return `An interview needs at least ${min} answers to count towards Job ready.`;
}

export const MESSAGES = {
  scoringInProgress: "Your feedback is already being prepared. Check the Report tab in a minute.",
  movedOn:
    "This interview has moved on, so this answer was not saved. Copy your text if you need it. Continue in the other tab, or reload and get feedback in the Report tab.",
  alreadyFinished:
    "This interview is already finished, so this answer was not saved. You can open it in the Report tab.",
  answerBlocked: "Your feedback is being prepared, so this answer was not saved.",
  notFound: "Interview not found",
  answersAppeared: "This interview now has saved answers. You can get feedback on them.",
  closeFailed: "We couldn't close this interview just now. Please try again.",
  closed: "Interview closed. There were no answers, so nothing was scored.",
  confirmFinish: "Finish this interview? You can't add more answers afterwards.",
  confirmClose: "Close this interview? You can't add answers afterwards.",
  preparing: "Preparing your feedback...",
  notCounted: "This interview was started before an update, so it doesn't count towards Job ready.",
  roleRequired: "Enter a target role to start your interview.",
  roleTooLong: `Use ${MAX_ROLE_CHARS} characters or fewer for the target role.`,
  skillsTooLong: `Use ${MAX_SKILLS_CHARS} characters or fewer for skills.`,
  roleSuggested: "From an earlier interview. You can change it.",
  scoresUnavailable: "We couldn't load the scores for your answers. Please open this report again later.",
  practiceNotCounted: "Practice interviews don't count towards Job ready.",
  leaveTitle: "Leave this interview?",
  leaveBody:
    "Your sent answers are saved, but text you haven't sent will be lost. The clock keeps running.",
  noAnswers: "This interview has no saved answers yet.",
  alreadyFinishedClose: "This interview is already finished. You can open it in the Report tab.",
  retryFailed:
    "We couldn't check this attempt just now. Your earlier answer and feedback are kept. Please try again in a few minutes.",
  sendFailed: "We couldn't reach the server. Your text is still in the box. Please send it again.",
  opening: "Opening...",
  openFailed: "We couldn't open this interview just now. Please try again.",
  clockKeptRunning: "The clock kept running while you were away.",
  questionPending: "Your next question is already being prepared. Try again in a moment.",
  gettingQuestion: "Getting your next question...",
  practiceNotContinued: "Practice interviews can't be continued. You can still finish this one here.",
} as const;

/** Why a finished interview does not count towards Job ready, or null when there is nothing to say. */
export function verdictNote(
  report: { excludedFromVerdict?: true; tooFewAnswers?: AnswerShortfall },
  verdictOn: boolean
): string | null {
  if (report.tooFewAnswers) {
    const { answered, needed } = report.tooFewAnswers;
    return verdictOn
      ? `This interview doesn't count towards Job ready. It has ${count(answered)} and needs at least ${needed}.`
      : null;
  }
  return report.excludedFromVerdict ? MESSAGES.notCounted : null;
}
