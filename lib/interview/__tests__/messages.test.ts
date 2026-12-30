import {
  ANSWER_COUNTER_FROM,
  MAX_ANSWER_CHARS,
  MESSAGES,
  answerCounter,
  answerTooLong,
  answersSaved,
  continueLabel,
  feedbackButtonLabel,
  minAnswersRule,
  noMoreQuestions,
  questionBudget,
  questionLimit,
  retryBudget,
  retryLimit,
  scoringBudget,
  scoringFailed,
  scoringFailedAfterFree,
  scoringLimit,
  timeUpForInterview,
  verdictNote,
} from "../messages";

const MAY = new Date(Date.UTC(2026, 4, 1));

describe("interview messages", () => {
  it("names the real length and the limit of an answer", () => {
    expect([ANSWER_COUNTER_FROM, MAX_ANSWER_CHARS]).toEqual([9_000, 10_000]);
    expect(answerTooLong(10_250)).toBe(
      "Your answer is too long: 10,250 characters. The limit is 10,000. Shorten it and send it again. Your text is still in the box."
    );
    expect(answerCounter(9_120)).toBe("9,120 of 10,000 characters");
  });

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

  it.each([
    [24 * 60_000 + 59_000, "Continue (24 min left)"],
    [60_000, "Continue (1 min left)"],
    [59_999, "Continue (less than 1 min left)"],
    [1_000, "Continue (less than 1 min left)"],
  ])("rounds the time left down: %d ms", (left, label) => {
    expect(continueLabel(left)).toBe(label);
  });

  it("explains why an interview cannot be continued", () => {
    expect(timeUpForInterview(1)).toBe("Time is up for this interview. You can get feedback on your 1 answer.");
    expect(timeUpForInterview(4)).toBe("Time is up for this interview. You can get feedback on your 4 answers.");
    expect(timeUpForInterview(0)).toBe(
      "Time is up for this interview. There are no saved answers, so you can close it."
    );
    expect(noMoreQuestions(40)).toBe(
      "There are no more questions in this interview. You can get feedback on your 40 answers."
    );
    expect(MESSAGES).toMatchObject({
      opening: "Opening...",
      openFailed: "We couldn't open this interview just now. Please try again.",
      clockKeptRunning: "The clock kept running while you were away.",
      questionPending: "Your next question is already being prepared. Try again in a moment.",
      gettingQuestion: "Getting your next question...",
      practiceNotContinued: "Practice interviews can't be continued. You can still finish this one here.",
    });
  });
});

describe("the minimum number of answers", () => {
  const short = (answered: number, needed = 5) => ({ excludedFromVerdict: true as const, tooFewAnswers: { answered, needed } });

  it("states the rule", () => {
    expect(minAnswersRule(5)).toBe("An interview needs at least 5 answers to count towards Job ready.");
    expect(MESSAGES.practiceNotCounted).toBe("Practice interviews don't count towards Job ready.");
  });

  it("explains why a short interview does not count, with its own minimum", () => {
    expect(verdictNote(short(3), true)).toBe(
      "This interview doesn't count towards Job ready. It has 3 answers and needs at least 5."
    );
    expect(verdictNote(short(1, 7), true)).toBe(
      "This interview doesn't count towards Job ready. It has 1 answer and needs at least 7."
    );
    expect(verdictNote(short(3), false)).toBeNull();
  });

  it.each([true, false])("keeps the earlier note, and has none for an interview that counts (verdict on: %p)", (on) => {
    expect(verdictNote({ excludedFromVerdict: true }, on)).toBe(MESSAGES.notCounted);
    expect(verdictNote({}, on)).toBeNull();
  });
});
