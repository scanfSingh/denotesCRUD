/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";

const FILES = ["app/announcements-actions.ts", "app/admin-announcements-actions.ts"];

describe.each(FILES)('"use server" file %s', (file) => {
  const src = fs.readFileSync(path.join(process.cwd(), file), "utf8");

  it('starts with "use server"', () => {
    expect(src.trimStart().startsWith('"use server"')).toBe(true);
  });

  it("exports only async functions (no consts, classes, sync functions or re-exports)", () => {
    const exports = src.split("\n").filter((l) => /^export\s/.test(l));
    expect(exports.length).toBeGreaterThan(0);
    for (const line of exports) {
      expect(line).toMatch(/^export\s+async\s+function\s/);
    }
    expect(src).not.toMatch(/^export\s*\{/m);
    expect(src).not.toMatch(/^export\s+default/m);
  });
});
