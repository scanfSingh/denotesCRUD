/** @jest-environment node */
import { parseExtraction, PARSE_ERROR } from "../extract";

describe("parseExtraction", () => {
  it("parses valid JSON", () => {
    const r = parseExtraction(
      JSON.stringify({ role: "Backend Engineer", level: "senior", requiredSkills: ["Node", "SQL"], plan: ["Study SQL"] })
    );
    expect(r).toEqual({
      ok: true,
      value: { role: "Backend Engineer", level: "senior", requiredSkills: ["Node", "SQL"], plan: ["Study SQL"] },
    });
  });
  it("handles fenced JSON and extra keys", () => {
    const r = parseExtraction('```json\n{"role":"Dev","requiredSkills":["Go"],"extra":1}\n```');
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value.level).toBe("unspecified");
  });
  it.each([[""], ["not json"], ["[]"], ["null"], ["{}"], ['{"requiredSkills":[]}'], ['{"requiredSkills":"x"}'], [undefined], [42]])(
    "returns a clean error for %p",
    (raw) => {
      expect(parseExtraction(raw as unknown)).toEqual({ ok: false, error: PARSE_ERROR });
    }
  );
  it("ignores wrong types inside lists", () => {
    const r = parseExtraction(JSON.stringify({ role: 5, requiredSkills: [1, null, "React", {}], plan: "no" }));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.requiredSkills).toEqual(["React"]);
      expect(r.value.plan).toEqual([]);
      expect(r.value.role).toBe("Role not stated");
    }
  });
  it("enforces caps and removes duplicates", () => {
    const skills = Array.from({ length: 40 }, (_, i) => `skill${i}`);
    const r = parseExtraction(
      JSON.stringify({
        role: "r".repeat(300),
        level: "l".repeat(300),
        requiredSkills: ["React", "react", ...skills.map((s) => s + "x".repeat(100))],
        plan: Array.from({ length: 9 }, () => "p".repeat(500)),
      })
    );
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.value.requiredSkills).toHaveLength(20);
      expect(r.value.requiredSkills.filter((s) => s.toLowerCase() === "react")).toHaveLength(1);
      expect(r.value.requiredSkills.every((s) => s.length <= 60)).toBe(true);
      expect(r.value.role).toHaveLength(80);
      expect(r.value.level).toHaveLength(40);
      expect(r.value.plan).toHaveLength(5);
      expect(r.value.plan[0]).toHaveLength(200);
    }
  });
});
