/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

it("QUICK_START.md has the owner's test, with the second device and CRON_SECRET", () => {
  const section = read("QUICK_START.md").split("## Account deletion")[1].split("\n## ")[0];
  for (const text of ["`account.selfDeletion`", "test account only", "second browser", "second device", "report card link", "Sign up again", "`CRON_SECRET`", "UPSTASH_VECTOR_REST_URL", "turn the flag off"]) {
    expect(section).toContain(text);
  }
});

it.each(["FEATURE_FLAGS.md", "PRODUCTION_CHECKLIST.md"])("%s names the flag, its default and CRON_SECRET", (f) => {
  const line = read(f).split("\n").find((l) => l.includes("NEXT_PUBLIC_FF_ACCOUNT_DELETION"))!;
  expect(line).toMatch(/off/);
  expect(line).toContain("CRON_SECRET");
  expect(line).toContain("QUICK_START.md");
});
