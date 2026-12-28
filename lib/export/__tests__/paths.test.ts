/** @jest-environment node */
import { libraryEntries, safeName, uniqueName, type Library } from "@/lib/export/paths";

it("makes names safe", () => {
  expect(safeName("../../etc/passwd")).toBe("etcpasswd");
  expect(safeName("..")).toBe("Untitled");
  expect(safeName('a\\b:c*d?e"f<g>h|i\u0000')).toBe("abcdefghi");
  expect(safeName("CON")).toBe("_CON");
  expect(safeName("com1.txt")).toBe("_com1.txt");
  expect(Array.from(safeName("😀".repeat(200)))).toHaveLength(80);
  expect(safeName("x\uD800y")).toBe("xy");
});

it("dedupes case-insensitively", () => {
  const used = new Set<string>();
  expect([uniqueName(used, "a", ".md"), uniqueName(used, "A", ".md"), uniqueName(used, "a", ".md")]).toEqual([
    "a.md",
    "A (2).md",
    "a (3).md",
  ]);
});

const library: Library = {
  subjects: [
    { id: "s1", title: "Backend" },
    { id: "s2", title: "Unfiled" },
  ],
  topics: [
    { id: "t1", title: "Caching", subjectId: "s1" },
    { id: "t2", title: "Redis", parentTopicId: "t1" },
    { id: "t3", title: "Other subject child", parentTopicId: "t1", subjectId: "s2" },
    { id: "t4", title: "Caching", subjectId: "s1" },
    { id: "t5", title: "Loose" },
    { id: "c1", title: "Cycle A", parentTopicId: "c2" },
    { id: "c2", title: "Cycle B", parentTopicId: "c1" },
    { id: "c3", title: "Below cycle", parentTopicId: "c1" },
    { id: "me", title: "Self", parentTopicId: "me" },
  ],
  notes: [
    { id: "n1", title: "Note", topicId: "t2" },
    { id: "n2", title: "Note", topicId: "t2" },
    { id: "n3", title: "_topic", topicId: "t1" },
    { id: "n4", title: "Orphan", topicId: "gone" },
    { id: "n5", title: "No topic" },
  ],
};

it("lays out subjects, topics and notes with each item exactly once", () => {
  const paths = libraryEntries(library, "notes/").map((e) => e.path);
  expect(paths.sort()).toEqual(
    [
      "notes/README.md",
      "notes/Backend/",
      "notes/Unfiled (2)/",
      "notes/Backend/Caching/_topic.md",
      "notes/Backend/Caching/Redis/_topic.md",
      "notes/Backend/Caching/Redis/Note.md",
      "notes/Backend/Caching/Redis/Note (2).md",
      "notes/Backend/Caching/_topic (2).md",
      "notes/Backend/Caching (2)/_topic.md",
      "notes/Unfiled (2)/Other subject child/_topic.md",
      "notes/No subject/Loose/_topic.md",
      "notes/No subject/Cycle A/_topic.md",
      "notes/No subject/Cycle B/_topic.md",
      "notes/No subject/Cycle A/Below cycle/_topic.md",
      "notes/No subject/Self/_topic.md",
      "notes/Unfiled/Orphan.md",
      "notes/Unfiled/No topic.md",
    ].sort()
  );
});
