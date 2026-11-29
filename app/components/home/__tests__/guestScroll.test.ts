/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";

const css = fs.readFileSync(path.resolve(__dirname, "../../../../styles/globals.css"), "utf8");

describe("guest page smooth scroll", () => {
  it("is only enabled inside prefers-reduced-motion: no-preference and scoped to data-guest-home", () => {
    const matches = css.match(/scroll-behavior:\s*smooth/g) ?? [];
    expect(matches).toHaveLength(1);
    const idx = css.indexOf("@media (prefers-reduced-motion: no-preference)");
    expect(idx).toBeGreaterThan(-1);
    const open = css.indexOf("{", idx);
    let depth = 1;
    let i = open + 1;
    while (depth > 0 && i < css.length) {
      if (css[i] === "{") depth++;
      else if (css[i] === "}") depth--;
      i++;
    }
    const block = css.slice(idx, i);
    expect(block).toMatch(/scroll-behavior:\s*smooth/);
    expect(block).toContain("html:has([data-guest-home])");
  });
});
