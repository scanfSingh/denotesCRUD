/** @jest-environment node */
import fs from "fs";
import path from "path";
import { ObjectId } from "mongodb";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { findDuplicateShares, formatReport, findDuplicateShareRecords, formatRecordReport } = require("../report-duplicate-shares");

const U1 = new ObjectId("507f1f77bcf86cd799439011");
const U2 = new ObjectId("507f1f77bcf86cd799439022");
const A = new ObjectId("507f1f77bcf86cd7994390aa");
const B = new ObjectId("507f1f77bcf86cd7994390bb");
const S1 = new ObjectId("507f1f77bcf86cd799439101");
const S2 = new ObjectId("507f1f77bcf86cd799439102");
const S3 = new ObjectId("507f1f77bcf86cd799439103");

describe("findDuplicateShares", () => {
  it("counts repeats across case and stored forms, grouped by sharer, as ids only", () => {
    const report = findDuplicateShares([
      { _id: S1, sharedBy: U1, topicIds: [A, new ObjectId(A.toString()), A.toString().toUpperCase(), B], sharedByName: "private" },
      { _id: S2, sharedBy: U1, topicIds: [B, B.toString()] },
      { _id: S3, sharedBy: U2, topicIds: [A, B] },
    ]);
    expect(report).toEqual({
      [U1.toString()]: [
        { shareId: S1.toString(), topicId: A.toString(), count: 3 },
        { shareId: S2.toString(), topicId: B.toString(), count: 2 },
      ],
    });
    const output = formatReport(report);
    expect(output).toContain(`user ${U1}\n  duplicateTopicIds: 2\n    share ${S1} topic ${A} x3\n    share ${S2} topic ${B} x2`);
    expect(output).not.toContain("private");
  });

  it("ignores the same id in different documents and empty lists", () => {
    expect(
      findDuplicateShares([
        { _id: S1, sharedBy: U1, topicIds: [A] },
        { _id: S2, sharedBy: U1, topicIds: [A] },
        { _id: S3, sharedBy: U2 },
        { _id: S3, sharedBy: U2, topicIds: null },
      ])
    ).toEqual({});
    expect(formatReport({})).toBe("No duplicate shared topic ids found.");
  });

  it("has no write operations in its source", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "report-duplicate-shares.js"), "utf8");
    expect(source).not.toMatch(/\.\s*(insert|update|delete|drop|bulkWrite|replace|rename|save|remove)\w*\s*\(/i);
    expect(source).not.toMatch(/findOneAnd|createIndex|aggregate|\$set|\$unset|\$out|\$merge/i);
  });
});

describe("findDuplicateShareRecords", () => {
  it("lists pairs with more than one record across string and ObjectId forms, ids only", () => {
    const report = findDuplicateShareRecords([
      { _id: S2, sharedBy: U1.toString().toUpperCase(), sharedWith: U2.toString(), sharedByName: "private" },
      { _id: S1, sharedBy: U1, sharedWith: U2 },
      { _id: S3, sharedBy: U2, sharedWith: U1 }, // reversed direction, single record
    ]);
    expect(report).toEqual({
      [U1.toString()]: [{ sharedWith: U2.toString(), shareIds: [S1.toString(), S2.toString()] }],
    });
    const output = formatRecordReport(report);
    expect(output).toBe(`user ${U1}\n  duplicatePairs: 1\n    sharedWith ${U2} shares ${S1} ${S2}`);
  });

  it("reports nothing for single records", () => {
    expect(findDuplicateShareRecords([{ _id: S1, sharedBy: U1, sharedWith: U2 }])).toEqual({});
    expect(formatRecordReport({})).toBe("No duplicate share records found.");
  });
});
