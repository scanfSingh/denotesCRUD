/** @jest-environment node */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "..");
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? (n === "__tests__" ? [] : walk(p)) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });

describe("lib/javaApi stays server-only", () => {
  it.each(["app/components", "app/crud", "app/topics"])("%s does not import lib/javaApi", (dir) => {
    for (const f of walk(join(root, dir))) expect(readFileSync(f, "utf8")).not.toMatch(/lib\/javaApi/);
  });
  it("no file under lib/javaApi is a client component", () => {
    for (const f of walk(join(root, "lib/javaApi"))) expect(readFileSync(f, "utf8")).not.toMatch(/^\s*["']use client["']/m);
  });
});
