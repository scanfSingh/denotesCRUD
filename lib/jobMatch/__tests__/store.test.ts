/** @jest-environment node */
const replaceOne = jest.fn();
const findOne = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ replaceOne, findOne }) }) }) },
}));

import { getJobMatch, saveJobMatch } from "../store";

beforeEach(() => jest.clearAllMocks());

describe("jobMatch store", () => {
  it("saves a capped summary only, replacing by userId", async () => {
    const out = await saveJobMatch("u1", {
      role: "r".repeat(200),
      level: "senior",
      requiredSkills: ["a"],
      matched: [{ skill: "a", source: "cv" }],
      gaps: [{ skill: "b", reason: "weak", averageScore: 3 }],
      plan: ["x"],
    });
    const [filter, doc, opts] = replaceOne.mock.calls[0];
    expect(filter).toEqual({ _id: "u1" });
    expect(opts).toEqual({ upsert: true });
    expect(Object.keys(doc).sort()).toEqual(["createdAt", "gaps", "level", "matched", "plan", "requiredSkills", "role"]);
    expect(doc.role).toHaveLength(80);
    expect(typeof out.createdAt).toBe("string");
  });
  it("returns null when nothing is saved", async () => {
    findOne.mockResolvedValue(null);
    expect(await getJobMatch("u1")).toBeNull();
  });
  it("maps a stored doc to a summary", async () => {
    findOne.mockResolvedValue({ _id: "u1", role: "R", level: "L", requiredSkills: [], matched: [], gaps: [], plan: [], createdAt: new Date(0) });
    expect((await getJobMatch("u1"))?.createdAt).toBe("1970-01-01T00:00:00.000Z");
  });
});
