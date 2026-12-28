/** @jest-environment node */
import fs from "fs";
import path from "path";
import { ObjectId } from "mongodb";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { findParentCycles, formatReport } = require("../report-topic-parent-cycles");

const U1 = new ObjectId("507f1f77bcf86cd799439011");
const U2 = new ObjectId("507f1f77bcf86cd799439022");
const id = (suffix: string) => new ObjectId(`507f1f77bcf86cd7994390${suffix}`);
const [A, B, C, D, E, F, G] = ["aa", "bb", "cc", "dd", "ee", "ff", "a1"].map(id);

describe("findParentCycles", () => {
  it("finds self-parents in any stored form", () => {
    const report = findParentCycles([
      { _id: A, userId: U1, parentTopicId: A.toString(), title: "private" },
      { _id: B, userId: U1, parentTopicId: new ObjectId(B.toString()) },
      { _id: C, userId: U1, parentTopicId: C.toString().toUpperCase() },
    ]);
    expect(report).toEqual({
      [U1.toString()]: { selfParentTopics: [A, B, C].map(String), parentCycles: [] },
    });
    expect(formatReport(report)).not.toContain("private");
  });

  it("lists each longer loop once from its smallest id, without the topics below it", () => {
    const report = findParentCycles([
      // tail below the first loop, listed before it
      { _id: G, userId: U1, parentTopicId: B.toString() },
      { _id: B, userId: U1, parentTopicId: A.toString().toUpperCase() },
      { _id: A, userId: U1, parentTopicId: B },
      { _id: E, userId: U1, parentTopicId: C.toString() },
      { _id: C, userId: U1, parentTopicId: D },
      { _id: D, userId: U1, parentTopicId: E.toString() },
    ]);
    expect(report[U1.toString()]).toEqual({
      selfParentTopics: [],
      parentCycles: [
        [A, B].map(String),
        [C, D, E].map(String),
      ],
    });
    const output = formatReport(report);
    expect(output).toContain(`user ${U1}\n  selfParentTopics: 0\n  parentCycles: 2\n    ${A} -> ${B} -> ${A}`);
    expect(output).toContain(`    ${C} -> ${D} -> ${E} -> ${C}`);
    expect(output).not.toContain(G.toString());
  });

  it("ignores valid chains, missing parents and links across users", () => {
    const report = findParentCycles([
      { _id: A, userId: U1 },
      { _id: B, userId: U1, parentTopicId: A.toString() },
      { _id: C, userId: U1, parentTopicId: B },
      { _id: D, userId: U1, parentTopicId: null },
      { _id: E, userId: U1, parentTopicId: "gone" },
      { _id: F, userId: U1, parentTopicId: G.toString() },
      { _id: G, userId: U2, parentTopicId: F.toString() },
    ]);
    expect(report).toEqual({});
    expect(formatReport(report)).toBe("No parent cycles found.");
  });

  it("has no write operations in its source", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "report-topic-parent-cycles.js"), "utf8");
    expect(source).not.toMatch(/\.\s*(insert|update|delete|drop|bulkWrite|replace|rename|save|remove)\w*\s*\(/i);
    expect(source).not.toMatch(/findOneAnd|createIndex|aggregate|\$set|\$unset|\$out|\$merge/i);
  });
});
