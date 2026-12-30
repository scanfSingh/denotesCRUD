import { MAX_PROCESS_CHARS } from "@/lib/audio/limits";
import {
  CHAT_FAILED,
  chatMessageTooLong,
  FEATURE_CHECK_FAILED,
  FEATURE_OFF,
  INTERVIEW_START_FAILED,
  INTERVIEW_START_FAILED_CV_SAVED,
  LEARNING_PLAN_FAILED,
  REVISION_TIP_FAILED,
  TRANSCRIPT_SAVED_WITHOUT_AI,
  TRANSCRIPT_TOO_LONG,
} from "../messages";

describe("AI messages", () => {
  it("has the exact texts of a feature that is off or could not be checked", () => {
    expect(FEATURE_OFF).toEqual({
      "interview.enabled": "Mock interviews are switched off right now.",
      "ragChat.enabled": "Notes chat is switched off right now.",
    });
    expect(FEATURE_CHECK_FAILED).toBe("We couldn't check this feature just now. Please try again in a moment.");
  });

  it("has the exact texts of a transcript that is too long for AI notes", () => {
    expect(MAX_PROCESS_CHARS).toBe(100_000);
    expect(TRANSCRIPT_TOO_LONG).toBe("This text is too long to process. The limit is 100,000 characters.");
    expect(TRANSCRIPT_SAVED_WITHOUT_AI).toBe(
      "This recording is too long for AI notes, so we saved the full transcript as a basic note."
    );
  });

  it("has the exact text of a chat message that is too long", () => {
    expect(chatMessageTooLong(2_001)).toBe(
      "Your message is too long: 2,001 characters. The limit is 2,000. Shorten it and send it again. Your text is still in the box."
    );
  });

  it("has the exact texts of an AI feature that could not answer", () => {
    expect(INTERVIEW_START_FAILED_CV_SAVED).toBe(
      "We couldn't start your interview just now. Your CV is saved. Please try again in a few minutes."
    );
    expect(INTERVIEW_START_FAILED).toBe("We couldn't start your interview just now. Please try again in a few minutes.");
    expect(CHAT_FAILED).toBe("The assistant couldn't answer just now. Please try again in a few minutes.");
    expect(LEARNING_PLAN_FAILED).toBe("We couldn't create your learning plan just now. Please try again in a few minutes.");
    expect(REVISION_TIP_FAILED).toBe("We couldn't create this tip just now. Please try again in a few minutes.");
  });
});
