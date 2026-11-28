import {
  containsWholePhrase,
  sanitizeAnswerScores,
  aggregateProgress,
  matchUserTopics,
  normalizeTopicKey,
} from "../progress";

const turns = [
  { question: "Q1", answer: "A1" },
  { question: "Q2", answer: "A2" },
  { question: "Q3" },
];

describe("normalizeTopicKey", () => {
  it("trims, collapses whitespace and lowercases", () => {
    expect(normalizeTopicKey("  React   Hooks ")).toBe("react hooks");
  });
});

describe("sanitizeAnswerScores", () => {
  it("returns [] for non-arrays", () => {
    expect(sanitizeAnswerScores(undefined, turns)).toEqual([]);
    expect(sanitizeAnswerScores("x", turns)).toEqual([]);
    expect(sanitizeAnswerScores({}, turns)).toEqual([]);
  });

  it("clamps scores to integers 1-10 and defaults topic", () => {
    const res = sanitizeAnswerScores(
      [
        { turn: 1, topic: "React", score: 0 },
        { turn: 2, topic: "  ", score: 15 },
      ],
      turns
    );
    expect(res.map((r) => r.score)).toEqual([1, 10]);
    expect(res[1].topic).toBe("General");
    expect(res[0]).toMatchObject({ turnIndex: 0, question: "Q1", answer: "A1", topicKey: "react" });
    expect(sanitizeAnswerScores([{ turn: 1, topic: "x", score: "7.6" }], turns)[0].score).toBe(8);
  });

  it("drops unknown, unanswered, duplicate, malformed and score-less entries", () => {
    const res = sanitizeAnswerScores(
      [
        { turn: 9, topic: "x", score: 5 },
        { turn: 3, topic: "x", score: 5 },
        { turn: 1, topic: "a", score: 5 },
        { turn: 1, topic: "b", score: 9 },
        null,
        "str",
        { turn: "abc", score: 5 },
        { turn: 2, topic: "c" },
      ],
      turns
    );
    expect(res).toHaveLength(1);
    expect(res[0]).toMatchObject({ turnIndex: 0, topic: "a", score: 5 });
  });
});

const ans = (topic: string, score: number, day = 1) => ({
  topic,
  topicKey: normalizeTopicKey(topic),
  score,
  createdAt: new Date(Date.UTC(2025, 0, day)),
});

describe("aggregateProgress", () => {
  it("builds a chronological trend excluding score 0", () => {
    const view = aggregateProgress(
      [
        { id: "b", role: "Dev", difficulty: "easy", score: 7, completedAt: new Date("2025-02-01") },
        { id: "z", role: "Dev", difficulty: "easy", score: 0, completedAt: new Date("2025-01-15") },
        { id: "a", role: "Dev", difficulty: "easy", score: 4, completedAt: new Date("2025-01-01") },
      ],
      [],
      6
    );
    expect(view.trend.map((t) => t.sessionId)).toEqual(["a", "b"]);
    expect(view.hasAnswerData).toBe(false);
  });

  it("computes topic averages sorted weakest first, grouped case-insensitively", () => {
    const view = aggregateProgress(
      [],
      [ans("React", 4, 1), ans("react", 6, 2), ans("SQL", 9, 3), ans("Docker", 2, 4)],
      6
    );
    expect(view.topics.map((t) => t.topic)).toEqual(["Docker", "react", "SQL"]);
    const react = view.topics.find((t) => t.topic === "react")!;
    expect(react).toMatchObject({ averageScore: 5, answerCount: 2, weakCount: 1 });
    expect(view.hasAnswerData).toBe(true);
  });

  it("only suggests topics below the threshold with a weak answer, ranked, and respects the threshold", () => {
    const data = [ans("A", 5), ans("A", 5), ans("B", 5), ans("C", 8), ans("D", 6)];
    const v6 = aggregateProgress([], data, 6);
    expect(v6.suggestions.map((s) => s.topic)).toEqual(["A", "B"]);
    expect(v6.suggestions[0]).toMatchObject({ averageScore: 5, weakCount: 2 });
    const v5 = aggregateProgress([], data, 5);
    expect(v5.suggestions).toEqual([]);
    const v9 = aggregateProgress([], data, 9);
    expect(v9.suggestions.map((s) => s.topic)).toContain("C");
  });

  it("ranks equal averages by weak count and caps at 8", () => {
    const many = Array.from({ length: 12 }, (_, i) => ans(`T${i}`, 3));
    expect(aggregateProgress([], many, 6).suggestions).toHaveLength(8);
    const view = aggregateProgress([], [ans("X", 2), ans("X", 6), ans("Y", 4), ans("Y", 4)], 6);
    expect(view.suggestions.map((s) => s.topic)).toEqual(["Y", "X"]);
  });
});

describe("matchUserTopics", () => {
  const sug = (topic: string) => ({ topic, averageScore: 3, weakCount: 1 });
  const topics = [
    { id: "1", title: "React Hooks Deep Dive" },
    { id: "2", title: "React" },
    { id: "3", title: "Databases" },
  ];

  it("prefers exact case-insensitive matches", () => {
    expect(matchUserTopics([sug("react")], topics)[0].matchedTopic).toEqual({ id: "2", title: "React" });
  });

  it("matches whole-word partials", () => {
    expect(matchUserTopics([sug("React hooks")], topics)[0].matchedTopic?.id).toBe("1");
    expect(matchUserTopics([sug("React testing")], topics)[0].matchedTopic?.id).toBe("2");
    expect(matchUserTopics([sug("Relational Databases")], topics)[0].matchedTopic?.id).toBe("3");
  });

  it("does not match substrings inside words or unrelated topics", () => {
    expect(matchUserTopics([sug("Reactive")], topics)[0].matchedTopic).toBeUndefined();
    expect(matchUserTopics([sug("Kubernetes")], topics)[0].matchedTopic).toBeUndefined();
  });
});

describe("sanitizeAnswerScores feedback and tip", () => {
  const turns = [{ question: "Q1", answer: "A1" }, { question: "Q2", answer: "A2" }];

  it("keeps clamped plain-text feedback and tip, stripping tags and control characters", () => {
    const out = sanitizeAnswerScores(
      [
        {
          turn: 1,
          topic: "React",
          score: 4,
          feedback: "<b>Missed</b> hooks\u0000\n rules " + "x".repeat(500),
          tip: "  <script>alert(1)</script>Review effects ",
        },
      ],
      turns
    );
    expect(out[0].feedback?.startsWith("Missed hooks rules x")).toBe(true);
    expect(out[0].feedback).not.toMatch(/[<>\u0000]/);
    expect(out[0].feedback?.length).toBeLessThanOrEqual(200);
    expect(out[0].tip).toBe("alert(1)Review effects");
  });

  it("drops non-string and empty values and keeps old-style entries valid", () => {
    const out = sanitizeAnswerScores(
      [
        { turn: 1, topic: "React", score: 4, feedback: 42, tip: "   " },
        { turn: 2, topic: "SQL", score: 9 },
      ],
      turns
    );
    expect(out).toHaveLength(2);
    expect(out[0]).not.toHaveProperty("feedback");
    expect(out[0]).not.toHaveProperty("tip");
    expect(out[1]).not.toHaveProperty("feedback");
  });
});

describe("containsWholePhrase", () => {
  it("matches whole phrases only", () => {
    expect(containsWholePhrase("react hooks", "react")).toBe(true);
    expect(containsWholePhrase("javascript", "java")).toBe(false);
    expect(containsWholePhrase("c++ basics", "c++")).toBe(true);
    expect(containsWholePhrase("anything", "")).toBe(false);
  });
});
