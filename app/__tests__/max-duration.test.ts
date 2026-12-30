/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "../..");

// The platform reads this as a literal, so the source text is what counts.
it.each([
  ["app/layout.tsx", 60],
  ["app/mock-interview/layout.tsx", 60],
  ["app/api/audio/process/route.ts", 60],
  ["app/api/audio/transcribe/route.ts", 60],
  ["app/api/cron/practice-reminders/route.ts", 60],
  ["app/api/interview/start/route.ts", 60],
  ["app/api/job-ready/cv/route.ts", 60],
  ["app/api/job-ready/cv/generate/route.ts", 60],
  ["app/api/rag/chat/route.ts", 60],
  ["app/api/rag/ingest/route.ts", 120],
  ["app/admin/knowledge/page.tsx", 120],
])("%s declares a limit of %i seconds", (file, seconds) => {
  const source = fs.readFileSync(path.join(ROOT, file), "utf8");
  expect(source).toMatch(new RegExp(`^export const maxDuration = ${seconds};$`, "m"));
});

it("no other page or layout replaces the limit of the root layout", () => {
  const files = (fs.readdirSync(path.join(ROOT, "app"), { recursive: true }) as string[]).filter((f) =>
    /(^|\/)(page|layout)\.tsx$/.test(f)
  );
  const declaring = files.filter((f) => fs.readFileSync(path.join(ROOT, "app", f), "utf8").includes("maxDuration"));
  expect(declaring.sort()).toEqual(["admin/knowledge/page.tsx", "layout.tsx", "mock-interview/layout.tsx"]);
});
