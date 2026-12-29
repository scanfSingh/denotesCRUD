/** @jest-environment node */
import fs from "fs";
import path from "path";
import { ObjectId } from "mongodb";
import { cvTopicEditReasons, type CvTopicDoc } from "@/lib/jobReady/cvEdits";
import { sha256Hex } from "@/lib/jobReady/cvPlanner";
import { isCvTopicUnedited } from "@/lib/jobReady/feedbackSection";

// eslint-disable-next-line @typescript-eslint/no-require-imports
const script = require("../report-cv-kept-topics");

const SUBJECT = "0000000000000000000000aa";
const HTML = "<p>secret body</p>";
const HEAD = "<h2>Interview feedback</h2>";
const BLOCK = "<h3>Mock interview (ref aaaaaaaaaaaa)</h3><ul><li><p>Tip: x</p></li></ul>";
const AT = new Date("2026-01-01T00:00:00.000Z");
const LATER = new Date("2026-02-01T00:00:00.000Z");

const base: CvTopicDoc = {
  title: "Secret Title",
  cvKey: "secret title",
  description: HTML,
  cvDescriptionHash: sha256Hex(HTML),
  subjectId: SUBJECT,
  linkedTopics: [],
  createdAt: AT,
  updatedAt: AT,
};
const titled = { ...base, cvTitleHash: sha256Hex("Secret Title") };
const WITH_FEEDBACK = `${HTML}<hr>${HEAD}${BLOCK}`;
const fed = { ...titled, description: WITH_FEEDBACK, cvFeedbackHash: sha256Hex(WITH_FEEDBACK) };

const CASES: CvTopicDoc[] = [
  base,
  titled,
  { ...titled, title: "secret title" },
  { ...titled, updatedAt: LATER },
  { ...base, updatedAt: LATER },
  { ...base, createdAt: undefined },
  { ...base, title: "Other", cvKey: undefined },
  { ...base, title: "  SECRET \u00a0 title " },
  { ...titled, parentTopicId: new ObjectId() },
  { ...titled, parentTopicId: "" },
  { ...titled, subjectId: new ObjectId(SUBJECT) },
  { ...titled, subjectId: undefined },
  { ...titled, linkedTopics: [new ObjectId()] },
  { ...titled, linkedTopics: undefined },
  { ...titled, cvEdited: true },
  { ...titled, description: undefined },
  { ...titled, cvDescriptionHash: undefined },
  fed,
  { ...fed, description: `${WITH_FEEDBACK}<p>mine</p>` },
  { ...fed, description: HTML },
  ...[
    `${HTML}<hr>${HEAD}${BLOCK}`,
    `${HTML}${HEAD}${BLOCK}`,
    `${HTML}<hr/>\n${HEAD}${BLOCK}`,
    `${HTML}<HR><H2 class="a">Interview&nbsp;feedback</H2>${BLOCK}`,
    `${HTML}<!-- <h2> --><hr>${HEAD}`,
    `${HTML}<blockquote>${HEAD}</blockquote>`,
    `${HTML}</div><hr>${HEAD}`,
    `${HTML}<p>mine<hr>${HEAD}`,
    `<p>mine</p><hr>${HEAD}${BLOCK}`,
    `${HTML}<h2>Interview feedback notes</h2>`,
  ].map((description) => ({ ...titled, description })),
];

describe("parity with cvTopicEditReasons", () => {
  it.each(CASES.map((doc, i) => [i, doc] as const))("case %i gives the same reasons", (_i, doc) => {
    const subjects = new Set([SUBJECT]);
    expect(script.cvTopicEditReasons(doc, subjects)).toEqual(cvTopicEditReasons(doc, subjects));
  });

  it.each(CASES.map((doc, i) => [i, doc] as const))("case %i agrees on the earlier rule", (_i, doc) => {
    expect(script.isUneditedByEarlierRule(doc)).toBe(
      isCvTopicUnedited(doc.description || "", doc.cvDescriptionHash)
    );
  });
});

describe("readReport", () => {
  const topics = [
    { ...titled, _id: "t1", userId: "u1" },
    { ...titled, _id: "t2", userId: "u1", title: "secret title" },
    { ...titled, _id: "t3", userId: "u1", title: "secret title", description: "<p>mine</p>" },
    { ...base, _id: "t4", userId: "u2", updatedAt: LATER },
    { ...fed, _id: "t5", userId: "u2" },
    { ...fed, _id: "t6", userId: "u2", description: `${WITH_FEEDBACK}<p>mine</p>` },
  ];
  const subjects = [
    { _id: SUBJECT, userId: "u1" },
    { _id: SUBJECT, userId: "u2" },
  ];
  const fake = (docs: Record<string, object[]>) => {
    const find = jest.fn();
    const db = {
      collection: (name: string) => ({
        find: (...args: unknown[]) => {
          find(name, ...args);
          return { toArray: async () => docs[name] };
        },
      }),
    };
    return { db, find };
  };

  it("lists only topics the old rule deletes and the new one keeps, without text", async () => {
    const { db, find } = fake({ topics, subjects });
    const report = await script.readReport(db, null);
    expect(report).toEqual({ u1: { t2: ["title"] }, u2: { t4: ["saved"], t6: ["description"] } });
    const output = script.formatReport(report);
    expect(output).toBe("user u1\n  topic t2: title\nuser u2\n  topic t4: saved\n  topic t6: description");
    expect(output.toLowerCase()).not.toContain("secret");
    expect(find.mock.calls.map(([name, filter]) => [name, filter])).toEqual([
      ["topics", { source: "cv" }],
      ["subjects", { source: "cv" }],
    ]);
  });

  it("scopes both reads to the given user", async () => {
    const { db, find } = fake({ topics: [], subjects: [] });
    expect(script.formatReport(await script.readReport(db, "u1"))).toBe("No CV topics affected.");
    for (const [, filter] of find.mock.calls) expect(filter).toEqual({ source: "cv", userId: "u1" });
  });
});

describe("the script", () => {
  it("validates --user", () => {
    expect(script.parseUserArg([])).toBeNull();
    expect(script.parseUserArg(["--user", SUBJECT])).toBe(SUBJECT);
    for (const args of [["--user"], ["--user", "abc"]]) {
      expect(() => script.parseUserArg(args)).toThrow("--user needs a 24 character user id.");
    }
  });

  it("never writes", () => {
    const source = fs.readFileSync(path.join(__dirname, "../report-cv-kept-topics.js"), "utf8");
    expect(source).not.toMatch(/\.((insert|update|delete)(One|Many)|replaceOne|bulkWrite|drop|findOneAnd\w+|createIndex(es)?)\s*\(/);
    expect(source).not.toContain("ensureAppIndexes");
  });
});
