import { MAX_PROCESS_CHARS } from "@/lib/audio/limits";
import {
  FEATURE_CHECK_FAILED,
  FEATURE_OFF,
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
});
