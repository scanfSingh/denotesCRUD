/**
 * Shared vectors for the Java port (backend/.../dailypractice). The same JSON is asserted by JUnit.
 * Generated once from this TS implementation: change either side and one of the two suites fails.
 */
import fs from "fs";
import path from "path";
import { pickDailyQuestion, rolePool, QUESTION_TEMPLATES, DEFAULT_ROLE } from "../questions";
import { istDayKey, addIstDays } from "../istDay";
import { nextStreak } from "../streak";

const file = path.join(process.cwd(), "backend/src/test/resources/vectors/daily-practice.json");
const vectors = JSON.parse(fs.readFileSync(file, "utf8"));

describe("daily-practice shared vectors", () => {
  it("pins the template list and default role", () => {
    expect(vectors.templates).toEqual([...QUESTION_TEMPLATES]);
    expect(vectors.defaultRole).toBe(DEFAULT_ROLE);
  });

  it("covers the hash edge cases (top bit set in word 0, word 1, both)", () => {
    expect(vectors.edgeCombos.map((e: { kind: string }) => e.kind).sort()).toEqual(["both", "w0", "w1"]);
  });

  it("has a meaningful number of vectors", () => {
    expect(vectors.picks.length).toBeGreaterThan(200);
    expect(vectors.rolePools.length).toBeGreaterThan(30);
  });

  type PickVector = {
    name: string; userId: string; day: string; cvTopics: string[]; topics: string[]; role: string | null;
    expected: { topic: string; question: string };
  };
  (vectors.picks as PickVector[]).forEach((v, i) => {
    it(`pick #${i} ${v.name}`, () => {
      expect(pickDailyQuestion({ userId: v.userId, day: v.day, cvTopics: v.cvTopics, topics: v.topics, role: v.role })).toEqual(v.expected);
    });
  });

  it("rolePool", () => {
    for (const r of vectors.rolePools) expect(rolePool(r.role)).toEqual(r.expected);
  });

  it("istDayKey", () => {
    for (const v of vectors.istDayKey) expect(istDayKey(new Date(v.instant))).toBe(v.expected);
  });

  it("addIstDays", () => {
    for (const v of vectors.addDays) expect(addIstDays(v.day, v.n)).toBe(v.expected);
  });

  it("nextStreak", () => {
    for (const v of vectors.streaks) expect(nextStreak(v.prev, v.day)).toEqual(v.expected);
  });
});
