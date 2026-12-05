import { buildSnapshot } from "../snapshot";
import { SENTINEL } from "../__testutils__/fixture";

describe("snapshot privacy", () => {
  it("contains no identifiers, email, or interview text", () => {
    const sessions = [8, 8, 9, 9, 8].map((score, i) => ({
      id: SENTINEL.userId,
      role: "Backend",
      difficulty: "Medium",
      score,
      completedAt: new Date(Date.UTC(2026, 0, 1 + i)),
    }));
    const snap = buildSnapshot({
      userName: "Ada Lovelace",
      sessions,
      skillTopics: [],
      questionsCount: 3,
      input: { nameFormat: "full", openToWork: false, location: "", linkedinUrl: "" },
    })!;
    const json = JSON.stringify(snap);
    for (const v of Object.values(SENTINEL)) expect(json).not.toContain(v);
    for (const k of ["userId", "_id", "email", "answer", "question", "sessionId"]) expect(Object.keys(snap)).not.toContain(k);
    expect(JSON.stringify(snap.scores)).not.toContain("sessionId");
  });
});
