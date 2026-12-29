/** @jest-environment node */
import vectors from "../../../backend/src/test/resources/vectors/topic-text.json";
import { canonicalDescription, canonicalSubjectId, canonicalTitle } from "../fields";

describe.each([
  ["title", canonicalTitle],
  ["description", canonicalDescription],
  ["subjectId", canonicalSubjectId],
] as const)("%s vectors", (field, fn) => {
  it.each(vectors[field])("$name", (v) => {
    expect(fn(v.in)).toBe(v.out);
  });
});

describe("canonical topic fields", () => {
  it("treats a non-string as empty", () => {
    for (const fn of [canonicalTitle, canonicalDescription, canonicalSubjectId]) {
      for (const raw of [undefined, null, 5, {}]) expect(fn(raw)).toBe("");
    }
  });

  it("trims whitespace left over after sanitising", () => {
    expect(canonicalDescription("<p>a</p>\n<script>x()</script>")).toBe("<p>a</p>");
  });
});
