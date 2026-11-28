import { readFileSync } from "fs";
import { join } from "path";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

describe("progress tracking docs", () => {
  it("documents the flag", () => {
    expect(read("FEATURE_FLAGS.md")).toContain("NEXT_PUBLIC_FF_INTERVIEW_PROGRESS");
  });
  it("documents the weak score threshold", () => {
    expect(read("MOCK_INTERVIEW_SETUP.md")).toContain("INTERVIEW_WEAK_SCORE_THRESHOLD");
  });
});
