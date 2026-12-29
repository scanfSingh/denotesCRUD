/** @jest-environment node */
import { ObjectId } from "mongodb";
import { cvTopicEditReasons, type CvTopicDoc } from "../cvEdits";
import { sha256Hex } from "../cvPlanner";

const SUBJECT = "0000000000000000000000aa";
const SECOND = "0000000000000000000000bb";
const SUBJECTS = new Set([SUBJECT, SECOND]);
const HTML = "<p>orig</p>";
const FEEDBACK = "<hr><h2>Interview feedback</h2><p>x</p>";
const AT = new Date("2026-01-01T00:00:00.000Z");
const LATER = new Date("2026-02-01T00:00:00.000Z");

const legacy: CvTopicDoc = {
  title: "React  Hooks",
  cvKey: "react hooks",
  description: HTML,
  cvDescriptionHash: sha256Hex(HTML),
  subjectId: new ObjectId(SUBJECT),
  linkedTopics: [],
  createdAt: AT,
  updatedAt: AT,
};
const current: CvTopicDoc = { ...legacy, cvTitleHash: sha256Hex("React  Hooks") };
const reasons = (doc: CvTopicDoc) => cvTopicEditReasons(doc, SUBJECTS);

describe("cvTopicEditReasons", () => {
  it("is empty for a topic as generated, even if a new one was saved since", () => {
    expect(reasons(current)).toEqual([]);
    expect(reasons({ ...current, updatedAt: LATER })).toEqual([]);
    expect(reasons(legacy)).toEqual([]);
  });

  it.each(["Vue", "react  hooks", "React Hooks"])("reports a title changed to %p", (title) => {
    expect(reasons({ ...current, title })).toEqual(["title"]);
  });

  it("reports an edited description but not an appended feedback section", () => {
    expect(reasons({ ...current, description: "<p>mine</p>" })).toEqual(["description"]);
    expect(reasons({ ...current, description: HTML + FEEDBACK })).toEqual([]);
    expect(reasons({ ...current, cvDescriptionHash: undefined })).toEqual(["description"]);
  });

  it("reports a parent in string or ObjectId form, not null or empty", () => {
    for (const parentTopicId of [SUBJECT, new ObjectId(SUBJECT)]) {
      expect(reasons({ ...current, parentTopicId })).toEqual(["parent"]);
    }
    for (const parentTopicId of [null, "", undefined]) {
      expect(reasons({ ...current, parentTopicId })).toEqual([]);
    }
  });

  it("reports a missing or non-CV subject, and accepts either id form of any CV subject", () => {
    for (const subjectId of [undefined, null, "", "0000000000000000000000cc", new ObjectId()]) {
      expect(reasons({ ...current, subjectId })).toEqual(["subject"]);
    }
    for (const subjectId of [SUBJECT, SECOND, new ObjectId(SECOND)]) {
      expect(reasons({ ...current, subjectId })).toEqual([]);
    }
    expect(cvTopicEditReasons(current, new Set())).toEqual(["subject"]);
  });

  it("reports links and the detach marker", () => {
    expect(reasons({ ...current, linkedTopics: [new ObjectId()] })).toEqual(["links"]);
    expect(reasons({ ...current, linkedTopics: undefined })).toEqual([]);
    expect(reasons({ ...current, cvEdited: true })).toEqual(["detached"]);
  });

  it.each<[string, Partial<CvTopicDoc>, string[]]>([
    ["was saved after creation", { updatedAt: LATER }, ["saved"]],
    ["has no createdAt", { createdAt: undefined }, ["saved"]],
    ["has no updatedAt", { updatedAt: undefined }, ["saved"]],
    ["no longer matches cvKey", { title: "Vue" }, ["title"]],
    ["has no cvKey", { cvKey: undefined }, ["title"]],
    ["has no description hash", { cvDescriptionHash: undefined }, ["description"]],
  ])("keeps an existing topic that %s", (_name, change, expected) => {
    expect(reasons({ ...legacy, ...change })).toEqual(expected);
  });
});
