import { readFileSync } from "fs";
import { join } from "path";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

describe("report card docs", () => {
  it("documents the flag and the public route", () => {
    expect(read("FEATURE_FLAGS.md")).toContain("NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD");
    expect(read("SECURITY_NOTES.md")).toContain("/u/<slug>");
  });
  it("says the admin value decides and /u/* needs the Report Card flag alone", () => {
    const entry = read("FEATURE_FLAGS.md").split("\n").find((l) => l.startsWith("- `NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD`"));
    expect(entry).toContain("The admin value at /admin/flags decides every report card gate");
    expect(entry).toContain("`/u/*` depends on the Report Card flag alone");
  });
});
