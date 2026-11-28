import { readFileSync } from "fs";
import { join } from "path";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

describe("job ready interview feedback docs", () => {
  it("documents both flags and their dependencies in FEATURE_FLAGS.md", () => {
    const doc = read("FEATURE_FLAGS.md");
    expect(doc).toContain("NEXT_PUBLIC_FF_JOB_READY_INTERVIEW");
    expect(doc).toContain("NEXT_PUBLIC_FF_JOB_READY_SUMMARY");
    expect(doc).toContain("jobReady.interviewFeedback");
    expect(doc).toContain("jobReady.readinessSummary");
  });

  it("documents the data, the section format, the opt-out and the unedited rule in MOCK_INTERVIEW_SETUP.md", () => {
    const doc = read("MOCK_INTERVIEW_SETUP.md");
    expect(doc).toContain("cvTopicTitles");
    expect(doc).toContain("Interview feedback");
    expect(doc).toContain("Add interview feedback to my CV topics");
    expect(doc).toContain("How job-ready am I?");
    expect(doc).toContain("does not count as an edit");
  });
});
