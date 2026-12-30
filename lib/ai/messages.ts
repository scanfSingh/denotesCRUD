/** Texts about AI features that are off, unavailable or given too much input. Pure, safe in client code. */
import { MAX_PROCESS_CHARS } from "@/lib/audio/limits";
import { MAX_CHAT_MESSAGE_CHARS } from "@/lib/rag/limits";

export const FEATURE_OFF = {
  "interview.enabled": "Mock interviews are switched off right now.",
  "ragChat.enabled": "Notes chat is switched off right now.",
} as const;

export const FEATURE_CHECK_FAILED = "We couldn't check this feature just now. Please try again in a moment.";

/** 413 reply of /api/audio/process. */
export const TRANSCRIPT_TOO_LONG = `This text is too long to process. The limit is ${MAX_PROCESS_CHARS.toLocaleString("en-US")} characters.`;

/** Audio Notes page, once such a transcript is saved. */
export const TRANSCRIPT_SAVED_WITHOUT_AI =
  "This recording is too long for AI notes, so we saved the full transcript as a basic note.";

/** Notes chat: on the page before sending, and the 413 reply of /api/rag/chat. */
export const chatMessageTooLong = (length: number) =>
  `Your message is too long: ${length.toLocaleString("en-US")} characters. The limit is ${MAX_CHAT_MESSAGE_CHARS.toLocaleString("en-US")}. Shorten it and send it again. Your text is still in the box.`;

const TRY_LATER = "Please try again in a few minutes.";

/** Only for a failed first question, once the CV is saved. */
export const INTERVIEW_START_FAILED_CV_SAVED = `We couldn't start your interview just now. Your CV is saved. ${TRY_LATER}`;
/** Any other failure to start, and a reply that is lost or not JSON. */
export const INTERVIEW_START_FAILED = `We couldn't start your interview just now. ${TRY_LATER}`;
export const CHAT_FAILED = `The assistant couldn't answer just now. ${TRY_LATER}`;
export const LEARNING_PLAN_FAILED = `We couldn't create your learning plan just now. ${TRY_LATER}`;
export const REVISION_TIP_FAILED = `We couldn't create this tip just now. ${TRY_LATER}`;
