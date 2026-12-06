/** @jest-environment node */
import { computeMatch } from "../compute";

describe("computeMatch", () => {
  it("matches from CV topics and user topics, case-insensitively", () => {
    const r = computeMatch(
      { requiredSkills: ["REACT", "Docker"] },
      [{ title: "react", averageScore: 8 }],
      [{ title: "Docker" }],
      6
    );
    expect(r.matched).toEqual([
      { skill: "REACT", source: "cv" },
      { skill: "Docker", source: "topic" },
    ]);
    expect(r.gaps).toEqual([]);
  });
  it("marks unmatched skills as missing", () => {
    const r = computeMatch({ requiredSkills: ["Kafka"] }, [], [{ title: "Notes" }], 6);
    expect(r.gaps).toEqual([{ skill: "Kafka", reason: "missing" }]);
  });
  it("marks weak CV topics as weak gaps, not matched", () => {
    const r = computeMatch({ requiredSkills: ["SQL"] }, [{ title: "SQL", averageScore: 4.44 }], [], 6);
    expect(r.matched).toEqual([]);
    expect(r.gaps).toEqual([{ skill: "SQL", reason: "weak", averageScore: 4.4 }]);
  });
  it("treats unpractised CV topics as matched", () => {
    const r = computeMatch({ requiredSkills: ["SQL"] }, [{ title: "SQL", averageScore: null }], [], 6);
    expect(r.matched).toHaveLength(1);
  });
  it("uses whole-phrase matching", () => {
    const r = computeMatch({ requiredSkills: ["React"] }, [], [{ title: "Reactive programming" }], 6);
    expect(r.matched).toEqual([]);
    expect(r.gaps).toHaveLength(1);
    const r2 = computeMatch({ requiredSkills: ["React"] }, [], [{ title: "React hooks" }], 6);
    expect(r2.matched).toHaveLength(1);
  });
});
