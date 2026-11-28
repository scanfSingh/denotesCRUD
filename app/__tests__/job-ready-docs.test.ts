import { readFileSync } from "fs";
import { join } from "path";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

describe("job ready docs", () => {
  it("documents the flag", () => {
    expect(read("FEATURE_FLAGS.md")).toContain("NEXT_PUBLIC_FF_JOB_READY_CV");
  });
  it("documents CV deletion behaviour and past interview copies", () => {
    const doc = read("MOCK_INTERVIEW_SETUP.md");
    expect(doc).toContain("Delete CV");
    expect(doc).toContain("Also remove my CV text from past mock interviews");
    expect(doc).toContain("Past interviews keep a copy");
    expect(doc).toContain("Restore skipped topics");
  });
});
