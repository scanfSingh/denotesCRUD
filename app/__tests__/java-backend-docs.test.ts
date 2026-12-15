/** @jest-environment node */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { JAVA_AREAS } from "@/lib/javaApi/config";

const read = (f: string) => readFileSync(join(__dirname, "..", "..", f), "utf8");

describe("java backend docs", () => {
  it("FEATURE_FLAGS.md documents the server-only switches", () => {
    const doc = read("FEATURE_FLAGS.md");
    for (const v of ["JAVA_API_ENABLED", "JAVA_API_TOPICS", "JAVA_API_SUBJECTS", "JAVA_API_TASKS", "JAVA_API_TOPIC_LINKS", "JAVA_API_URL", "JAVA_API_SECRET"]) expect(doc).toContain(v);
    expect(doc).not.toMatch(/NEXT_PUBLIC_\w*JAVA/);
  });
  it("every registered Java area env var is documented", () => {
    const doc = read("FEATURE_FLAGS.md");
    for (const name of Object.values(JAVA_AREAS)) expect(doc).toContain(name);
  });
  it("master switch is documented everywhere it should be", () => {
    for (const f of ["FEATURE_FLAGS.md", "QUICK_START.md", "backend/README.md", ".claude/skills/denotes-project/SKILL.md"]) {
      expect(read(f)).toContain("JAVA_API_ENABLED");
    }
  });
  it("infra README has deploy steps and rollback", () => {
    const doc = read("infra/README.md");
    expect(doc).toMatch(/Deploy/);
    expect(doc).toMatch(/Rollback/);
  });
});
