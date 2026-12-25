/** @jest-environment node */
import fs from "fs";
import path from "path";
import { ObjectId } from "mongodb";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const { findOrphans, formatReport } = require("../report-orphan-topics");

const U1 = new ObjectId("507f1f77bcf86cd799439011");
const U2 = new ObjectId("507f1f77bcf86cd799439022");
const ROOT = new ObjectId("507f1f77bcf86cd7994390a1");
const GONE = new ObjectId("507f1f77bcf86cd7994390ff");
const OTHERS = new ObjectId("507f1f77bcf86cd7994390b2");

const topics = [
  { _id: ROOT, userId: U1 },
  { _id: "child-ok-string", userId: U1, parentTopicId: ROOT.toString() },
  { _id: "child-ok-oid", userId: U1, parentTopicId: ROOT },
  { _id: "orphan-string", userId: U1, parentTopicId: GONE.toString() },
  { _id: "orphan-oid", userId: U1, parentTopicId: GONE },
  { _id: "cleared", userId: U1, parentTopicId: null },
  { _id: OTHERS, userId: U2 },
  { _id: "foreign-parent", userId: U2, parentTopicId: ROOT.toString() },
];

describe("findOrphans", () => {
  it("lists missing parents, note topics and shared ids per user, as ids only", () => {
    const report = findOrphans(
      topics,
      [
        { _id: "n-ok", userId: U1, topicId: ROOT.toString() },
        { _id: "n-none", userId: U1 },
        { _id: "n-null", userId: U1, topicId: null },
        { _id: "n-gone", userId: U1, topicId: GONE.toString(), title: "private" },
        { _id: "n-gone-oid", userId: U1, topicId: GONE },
        { _id: "n-foreign", userId: U2, topicId: ROOT },
      ],
      [
        { sharedBy: U1, topicIds: [ROOT, GONE] },
        { sharedBy: U1, topicIds: [GONE] },
        { sharedBy: U2, topicIds: [OTHERS] },
        { sharedBy: U2 },
      ]
    );
    expect(report).toEqual({
      [U1.toString()]: {
        topicsMissingParent: ["orphan-string", "orphan-oid"],
        notesMissingTopic: ["n-gone", "n-gone-oid"],
        sharedIdsMissingTopic: [GONE.toString()],
      },
      [U2.toString()]: {
        topicsMissingParent: ["foreign-parent"],
        notesMissingTopic: ["n-foreign"],
        sharedIdsMissingTopic: [],
      },
    });
    expect(formatReport(report)).toContain("notesMissingTopic: 2");
    expect(formatReport(report)).not.toContain("private");
  });

  it("reports nothing for clean data", () => {
    expect(findOrphans([{ _id: ROOT, userId: U1 }], [], [])).toEqual({});
    expect(formatReport({})).toBe("No orphans found.");
  });

  it("has no write operations in its source", () => {
    const source = fs.readFileSync(path.join(__dirname, "..", "report-orphan-topics.js"), "utf8");
    expect(source).not.toMatch(/\.\s*(insert|update|delete|drop|bulkWrite|replace|rename|save|remove)\w*\s*\(/i);
    expect(source).not.toMatch(/findOneAnd|createIndex|aggregate|\$set|\$unset|\$out|\$merge/i);
  });
});
