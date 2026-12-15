/** @jest-environment node */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const read = (f: string) => readFileSync(join(__dirname, "..", "..", f), "utf8");

describe("java backend docs", () => {
  it("FEATURE_FLAGS.md documents the server-only switches", () => {
    const doc = read("FEATURE_FLAGS.md");
    for (const v of ["JAVA_API_TOPICS", "JAVA_API_URL", "JAVA_API_SECRET"]) expect(doc).toContain(v);
    expect(doc).not.toMatch(/NEXT_PUBLIC_\w*JAVA/);
  });
  it("infra README has deploy steps and rollback", () => {
    const doc = read("infra/README.md");
    expect(doc).toMatch(/Deploy/);
    expect(doc).toMatch(/Rollback/);
  });
});
