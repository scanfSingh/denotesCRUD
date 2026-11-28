import { groupAnswersByCvTopic, matchCvTopics } from "../cvMatch";

const cv = [
  { id: "1", title: "React", cvKey: "react" },
  { id: "2", title: "Node.js", cvKey: "node.js" },
  { id: "3", title: "System Design", cvKey: "system design" },
];

describe("matchCvTopics", () => {
  it("matches an exact normalised key (case and whitespace insensitive)", () => {
    expect(matchCvTopics("  REACT ", cv)?.id).toBe("1");
    expect(matchCvTopics("system   design", cv)?.id).toBe("3");
  });

  it("matches whole phrases in both directions", () => {
    expect(matchCvTopics("react hooks", cv)?.id).toBe("1");
    expect(matchCvTopics("distributed system design interview", cv)?.id).toBe("3");
    const wide = [{ id: "9", title: "React and Redux", cvKey: "react and redux" }];
    expect(matchCvTopics("react", wide)?.id).toBe("9");
  });

  it("does not match partial words", () => {
    const js = [{ id: "5", title: "JavaScript", cvKey: "javascript" }];
    expect(matchCvTopics("java", js)).toBeNull();
    expect(matchCvTopics("reactive", cv)).toBeNull();
  });

  it("prefers the exact key over an earlier phrase match", () => {
    const list = [
      { id: "a", title: "React Native", cvKey: "react native" },
      { id: "b", title: "React", cvKey: "react" },
    ];
    expect(matchCvTopics("react", list)?.id).toBe("b");
  });

  it("returns null for empty labels and unmatched labels", () => {
    expect(matchCvTopics("", cv)).toBeNull();
    expect(matchCvTopics("Kubernetes", cv)).toBeNull();
  });
});

describe("groupAnswersByCvTopic", () => {
  it("groups by cvKey and keeps non-CV answers in other", () => {
    const answers = [
      { topic: "React", topicKey: "react", score: 5 },
      { topic: "Docker", topicKey: "docker", score: 7 },
      { topic: "node.js", topicKey: "node.js", score: 4 },
      { topic: "React hooks", topicKey: "react hooks", score: 6 },
    ];
    const { byCvKey, other } = groupAnswersByCvTopic(answers, cv);
    expect(byCvKey.get("react")).toHaveLength(2);
    expect(byCvKey.get("node.js")).toHaveLength(1);
    expect(other.map((a) => a.topic)).toEqual(["Docker"]);
  });

  it("computes the key when topicKey is missing", () => {
    const { byCvKey } = groupAnswersByCvTopic([{ topic: " React " }], cv);
    expect(byCvKey.get("react")).toHaveLength(1);
  });
});
