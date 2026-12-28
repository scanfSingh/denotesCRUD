/** @jest-environment node */
import fs from "fs";
import path from "path";
import { ObjectId } from "mongodb";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { findSelfLinks, formatReport } = require("../report-topic-self-links");

const U1 = new ObjectId("507f1f77bcf86cd799439011");
const U2 = new ObjectId("507f1f77bcf86cd799439022");
const A = new ObjectId("507f1f77bcf86cd7994390aa");
const B = new ObjectId("507f1f77bcf86cd7994390bb");
const C = new ObjectId("507f1f77bcf86cd7994390cc");
const D = new ObjectId("507f1f77bcf86cd7994390dd");

describe("findSelfLinks", () => {
  it("finds self-links in any stored form, grouped by user, as ids only", () => {
    const report = findSelfLinks([
      { _id: A, userId: U1, linkedTopics: [B, new ObjectId(A.toString())], title: "private" },
      { _id: B, userId: U1, linkedTopics: [B.toString(), B] },
      { _id: C, userId: U2, linkedTopics: [C.toString().toUpperCase()] },
      { _id: D, userId: U2, linkedTopics: [A, B.toString()] },
      { _id: "no-links", userId: U2 },
      { _id: "null-links", userId: U2, linkedTopics: null },
    ]);
    expect(report).toEqual({
      [U1.toString()]: [A.toString(), B.toString()],
      [U2.toString()]: [C.toString()],
    });
    const output = formatReport(report);
    expect(output).toContain(`user ${U1}\n  selfLinkedTopics: 2\n    ${A}\n    ${B}`);
    expect(output).not.toContain("private");
  });

  it("reports nothing for clean data", () => {
    expect(findSelfLinks([{ _id: A, userId: U1, linkedTopics: [B] }])).toEqual({});
    expect(formatReport({})).toBe("No self-links found.");
  });

  it("has no write operations in its source", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "report-topic-self-links.js"), "utf8");
    expect(source).not.toMatch(/\.\s*(insert|update|delete|drop|bulkWrite|replace|rename|save|remove)\w*\s*\(/i);
    expect(source).not.toMatch(/findOneAnd|createIndex|aggregate|\$set|\$unset|\$out|\$merge/i);
  });
});
