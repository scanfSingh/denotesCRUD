/** @jest-environment node */
import fs from "fs";
import path from "path";
import { ObjectId } from "mongodb";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { findSelfRequests, formatReport } = require("../report-self-friendships");

const U1 = new ObjectId("507f1f77bcf86cd7994390aa");
const U2 = new ObjectId("507f1f77bcf86cd7994390bb");

describe("findSelfRequests", () => {
  it("finds self rows in any stored form, grouped by user and status, as ids only", () => {
    const report = findSelfRequests([
      { _id: "r1", from: U1, to: new ObjectId(U1.toString()), status: "accepted", fromName: "private name" },
      { _id: "r2", from: U1, to: U1.toString(), status: "pending" },
      { _id: "r3", from: U2.toString().toUpperCase(), to: U2, status: "rejected" },
      { _id: "r4", from: U1, to: U2, status: "accepted" },
      { _id: "r5", from: U1, status: "pending" },
      { _id: "r6", to: U1, status: "pending" },
      { _id: "r7", status: "pending" },
    ]);
    expect(report).toEqual({
      [U1.toString()]: { accepted: ["r1"], pending: ["r2"] },
      [U2.toString()]: { rejected: ["r3"] },
    });
    const output = formatReport(report);
    expect(output).toContain(`user ${U1}\n  accepted: 1\n    r1\n  pending: 1\n    r2`);
    expect(output).toContain(`user ${U2}\n  rejected: 1\n    r3`);
    expect(output).not.toContain("private name");
  });

  it("reports nothing for clean data", () => {
    expect(findSelfRequests([{ _id: "r1", from: U1, to: U2, status: "accepted" }])).toEqual({});
    expect(formatReport({})).toBe("No self friend requests or self friendships found.");
  });

  it("has no write operations in its source", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "report-self-friendships.js"), "utf8");
    expect(source).not.toMatch(/\.\s*(insert|update|delete|drop|bulkWrite|replace|rename|save|remove)\w*\s*\(/i);
    expect(source).not.toMatch(/findOneAnd|createIndex|aggregate|\$set|\$unset|\$out|\$merge/i);
  });
});
