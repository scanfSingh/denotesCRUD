import { pickDailyQuestion, rolePool, QUESTION_TEMPLATES } from "../questions";

const base = { userId: "a".repeat(24), day: "2026-12-05", cvTopics: [], topics: [] as string[], role: null };

describe("pickDailyQuestion", () => {
  it("is deterministic for the same inputs", () => {
    const input = { ...base, topics: ["Redis", "Kafka", "SQL"] };
    expect(pickDailyQuestion(input)).toEqual(pickDailyQuestion({ ...input, topics: ["SQL", "Redis", "Kafka"] }));
  });
  it("can differ on another day", () => {
    const topics = ["A", "B", "C", "D", "E", "F", "G", "H"];
    const seen = new Set<string>();
    for (let d = 1; d <= 20; d++) {
      seen.add(pickDailyQuestion({ ...base, topics, day: `2026-12-${String(d).padStart(2, "0")}` }).question);
    }
    expect(seen.size).toBeGreaterThan(1);
  });
  it("prefers CV topics, then own topics, then the role pool", () => {
    expect(pickDailyQuestion({ ...base, cvTopics: ["CVOnly"], topics: ["Own"] }).topic).toBe("CVOnly");
    expect(pickDailyQuestion({ ...base, topics: ["Own"] }).topic).toBe("Own");
    expect(rolePool(null)).toContain(pickDailyQuestion(base).topic);
  });
  it("falls back to Software Engineer pool for unknown or empty roles", () => {
    expect(rolePool("")).toEqual(rolePool("Software Engineer"));
    expect(rolePool("Astronaut")).toEqual(rolePool(undefined));
    expect(rolePool("Frontend Developer")).not.toEqual(rolePool(undefined));
  });
  it("uses a template and embeds the topic", () => {
    const { topic, question } = pickDailyQuestion({ ...base, topics: ["Redis"] });
    expect(topic).toBe("Redis");
    expect(question).toContain("Redis");
    expect(QUESTION_TEMPLATES.some((t) => t.replace("{topic}", "Redis") === question)).toBe(true);
  });
});
