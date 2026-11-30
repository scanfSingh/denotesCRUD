/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

describe("admin docs", () => {
  it("FEATURE_FLAGS.md describes the admin flag page (defaults, Override, Reset) without a new flag row", () => {
    const doc = read("FEATURE_FLAGS.md");
    expect(doc).toMatch(/\/admin\/flags/);
    expect(doc).toMatch(/default On\/Off/);
    expect(doc).toMatch(/Override/);
    expect(doc).toMatch(/Reset/);
    expect(doc).not.toMatch(/NEXT_PUBLIC_FF_ADMIN/);
  });

  it("LLD lists the admin sub-routes", () => {
    const lld = read("docs/LLD.md");
    for (const r of ["/admin/users", "/admin/flags", "/admin/knowledge"]) expect(lld).toContain(r);
  });
});
