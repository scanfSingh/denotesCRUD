import { variantForSize, showDotForSize, LOGO_GEOMETRY, TILE_RADIUS } from "@/lib/brand/logo";

describe("variantForSize", () => {
  it.each([
    [16, "micro"],
    [20, "micro"],
    [21, "compact"],
    [32, "compact"],
    [33, "detailed"],
    [140, "detailed"],
  ])("size %i -> %s", (size, expected) => {
    expect(variantForSize(size)).toBe(expected);
  });

  it("shows the dot only from size 64", () => {
    expect(showDotForSize(63)).toBe(false);
    expect(showDotForSize(64)).toBe(true);
  });

  it("uses a 22% tile radius and the specified strokes", () => {
    expect(TILE_RADIUS).toBeCloseTo(14.08);
    expect(LOGO_GEOMETRY.detailed.bowlStrokeWidth).toBe(6);
    expect(LOGO_GEOMETRY.compact.bowlStrokeWidth).toBe(7);
    expect(LOGO_GEOMETRY.micro.bowlStrokeWidth).toBe(8);
  });
});
