import {
  MODES,
  buildStartLabel,
  formatRoundModeLabel,
  levelTrend,
  nextLevel,
  normalizeSessionSettings,
  parseAdaptive,
  parseMode,
  parseRound,
  sanitizeAnswerFeedback,
} from "../rounds";

describe("parseRound / parseMode / parseAdaptive", () => {
  it("accepts valid values and defaults invalid ones", () => {
    expect(parseRound("hr")).toBe("hr");
    expect(parseRound("system-design")).toBe("system-design");
    expect(parseRound("nope")).toBe("technical");
    expect(parseRound(null)).toBe("technical");
    expect(parseMode("practice")).toBe("practice");
    expect(parseMode("x")).toBe("real");
    expect(parseAdaptive("true")).toBe(true);
    expect(parseAdaptive("yes")).toBe(false);
  });
});

describe("nextLevel / levelTrend", () => {
  it("is harder at >= 8, easier at <= 5, same at 6-7", () => {
    expect(nextLevel("medium", 8)).toBe("hard");
    expect(nextLevel("medium", 5)).toBe("easy");
    expect(nextLevel("medium", 6)).toBe("medium");
    expect(nextLevel("medium", 7)).toBe("medium");
    expect(levelTrend("medium", 9)).toBe("harder");
    expect(levelTrend("medium", 3)).toBe("easier");
    expect(levelTrend("medium", 6)).toBe("same");
  });

  it("clamps at easy and hard", () => {
    expect(nextLevel("hard", 10)).toBe("hard");
    expect(nextLevel("easy", 1)).toBe("easy");
    expect(levelTrend("hard", 10)).toBe("same");
  });
});

describe("normalizeSessionSettings", () => {
  it("defaults old sessions to technical / real / non-adaptive", () => {
    expect(normalizeSessionSettings({})).toEqual({ round: "technical", mode: "real", adaptive: false });
    expect(normalizeSessionSettings(null)).toEqual({ round: "technical", mode: "real", adaptive: false });
  });
  it("keeps stored values", () => {
    expect(normalizeSessionSettings({ round: "hr", mode: "practice", adaptive: true })).toEqual({
      round: "hr",
      mode: "practice",
      adaptive: true,
    });
  });
});

describe("labels", () => {
  it("builds the start label", () => {
    expect(buildStartLabel("technical", "practice", 30)).toBe("Start technical practice · 30 min");
    expect(buildStartLabel("system-design", "real", 60)).toBe("Start system design interview · 60 min");
    expect(buildStartLabel("hr", "practice", 90)).toBe("Start HR round practice · 90 min");
  });
  it("formats round/mode labels", () => {
    expect(formatRoundModeLabel("technical", "practice")).toBe("Technical · Practice");
    expect(formatRoundModeLabel("behavioral", "real")).toBe("Behavioral · Real");
  });
});

describe("sanitizeAnswerFeedback", () => {
  it("cleans and caps items", () => {
    const fb = sanitizeAnswerFeedback({
      score: 7.4,
      right: ["<b>good</b>", "a", "b", "c", "d"],
      missing: ["x"],
      strong: [],
    });
    expect(fb).toEqual({ score: 7, right: ["good", "a", "b", "c"], missing: ["x"], strong: [] });
  });
  it("returns null for malformed input", () => {
    expect(sanitizeAnswerFeedback(null)).toBeNull();
    expect(sanitizeAnswerFeedback("x")).toBeNull();
    expect(sanitizeAnswerFeedback({ right: ["a"] })).toBeNull();
    expect(sanitizeAnswerFeedback({ score: 11, right: ["a"] })).toBeNull();
    expect(sanitizeAnswerFeedback({ score: 5 })).toBeNull();
  });
});

it("does not promise that every real interview counts towards Job ready", () => {
  expect(MODES.real.description).toBe("No feedback until the end, like the real thing. Can count towards Job ready.");
});
