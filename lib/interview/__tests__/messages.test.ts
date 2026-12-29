import {
  MESSAGES,
  answersSaved,
  feedbackButtonLabel,
  questionBudget,
  questionLimit,
  retryBudget,
  retryLimit,
  scoringBudget,
  scoringFailed,
  scoringFailedAfterFree,
  scoringLimit,
} from "../messages";

const MAY = new Date(Date.UTC(2026, 4, 1));

describe("interview messages", () => {
  it("counts answers in the singular and plural", () => {
    expect(feedbackButtonLabel(1)).toBe("Get feedback on your 1 answer");
    expect(feedbackButtonLabel(4)).toBe("Get feedback on your 4 answers");
    expect(answersSaved(1)).toBe("Your 1 answer is saved.");
    expect(answersSaved(4)).toBe("Your 4 answers are saved.");
    expect(answersSaved()).toBe("Your answers are saved.");
  });

  it("names the reset month in UTC", () => {
    expect(questionBudget(2, MAY)).toBe(
      "Your answer is saved. AI features are paused for the rest of the month. You can get feedback on your 2 answers after 1 May."
    );
    expect(scoringBudget(2, MAY)).toBe(
      "Your 2 answers are saved. AI features are paused for the rest of the month. Try again after 1 May."
    );
    expect(retryBudget(MAY)).toBe(
      "Your earlier answer and feedback are kept. AI features are paused for the rest of the month. Try again after 1 May."
    );
  });

  it("explains limits and failures", () => {
    expect(questionLimit()).toBe(
      "Your answer is saved. You've reached today's limit for mock interviews, so there are no more questions today."
    );
    expect(scoringLimit(3)).toBe(
      "Your 3 answers are saved. You've reached today's limit for mock interviews. Try again after 00:00 UTC."
    );
    expect(retryLimit()).toBe(
      "Your earlier answer and feedback are kept. You've reached today's limit for mock interviews. Try again after 00:00 UTC."
    );
    expect(scoringFailed(3)).toBe(
      "We couldn't prepare your feedback just now. Your 3 answers are saved. Please try again in a few minutes."
    );
    expect(scoringFailedAfterFree(3)).toBe(
      "We couldn't prepare your feedback after 3 tries. Your 3 answers are saved. You can try again; each new try counts towards today's mock interview limit."
    );
    expect(MESSAGES.scoringInProgress).toBe(
      "Your feedback is already being prepared. Check the Report tab in a minute."
    );
  });
});
