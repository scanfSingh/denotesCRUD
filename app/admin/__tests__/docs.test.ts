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
    for (const r of ["/admin/users", "/admin/flags", "/admin/knowledge", "/admin/ai-spend"]) expect(lld).toContain(r);
  });
  it("QUICK_START.md, FEATURE_FLAGS.md and the project skill document the AI budget env vars and that admins are not exempt", () => {
    const skill = read(".claude/skills/denotes-project/SKILL.md");
    for (const doc of [read("QUICK_START.md"), read("FEATURE_FLAGS.md"), skill]) {
      for (const v of ["AI_BUDGET_OPENAI_USD", "AI_BUDGET_GEMINI_USD", "AI_BUDGET_GROQ_USD"]) expect(doc).toContain(v);
    }
    expect(read("QUICK_START.md")).toMatch(/not exempt/);
    expect(read("FEATURE_FLAGS.md")).toMatch(/not exempt/);
    expect(read("FEATURE_FLAGS.md")).toContain("AI_PRICE_GEMINI_FLASH_INPUT_PER_M");
    expect(skill).toMatch(/not exempt/);
  });
});
