/** @jest-environment node */
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "..");
const roadmap = readFileSync(join(root, "specs/changes/java-common-flag/roadmap.md"), "utf8");

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

describe("java migration roadmap completeness", () => {
  const actionFiles = readdirSync(join(root, "app")).filter((n) => n === "actions.ts" || /-actions\.ts$/.test(n));
  it("lists every exported server action", () => {
    expect(actionFiles.length).toBeGreaterThan(0);
    const missing: string[] = [];
    for (const f of actionFiles) {
      const src = readFileSync(join(root, "app", f), "utf8");
      for (const m of Array.from(src.matchAll(/^export\s+async\s+function\s+(\w+)/gm))) {
        if (!new RegExp(`\\b${m[1]}\\b`).test(roadmap)) missing.push(`${f}:${m[1]}`);
      }
    }
    expect(missing).toEqual([]);
  });
  it("lists every route.ts under app/api", () => {
    const routes = walk(join(root, "app/api"))
      .filter((p) => p.endsWith("route.ts"))
      .map((p) => p.slice(root.length + 1).split("\\").join("/"));
    expect(routes.length).toBeGreaterThan(0);
    expect(routes.filter((r) => !roadmap.includes(r))).toEqual([]);
  });
});
