/** @jest-environment node */
import { validateJd } from "../validate";

describe("validateJd", () => {
  it("rejects non-strings", () => {
    for (const v of [undefined, null, 5, {}, ["x"]]) expect(validateJd(v).ok).toBe(false);
  });
  it("rejects under 200 chars after trim", () => {
    expect(validateJd("a".repeat(199)).ok).toBe(false);
    expect(validateJd("  " + "a".repeat(199) + "  ").ok).toBe(false);
  });
  it("accepts 200 and 8000", () => {
    expect(validateJd("a".repeat(200)).ok).toBe(true);
    expect(validateJd("a".repeat(8000)).ok).toBe(true);
  });
  it("rejects over 8000", () => {
    expect(validateJd("a".repeat(8001)).ok).toBe(false);
  });
  it("trims and strips control characters", () => {
    const r = validateJd(`  ${"a".repeat(150)}\u0000${"b".repeat(60)}  `);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.value).not.toMatch(/\u0000/);
  });
});
