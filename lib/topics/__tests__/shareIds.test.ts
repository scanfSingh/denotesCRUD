/** @jest-environment node */
import { normalizeShareIds } from "../shareIds";

const A = "507f1f77bcf86cd7994390aa";
const B = "507f1f77bcf86cd7994390bb";

describe("normalizeShareIds", () => {
  it("trims, lowercases and de-duplicates in first-seen order", () => {
    expect(normalizeShareIds([B.toUpperCase(), A, ` ${B} `, A.toUpperCase()])).toEqual([B, A]);
    expect(normalizeShareIds([])).toEqual([]);
  });

  it.each([
    ["a short string", "abc"],
    ["a 12-character string", "aaaaaaaaaaaa"],
    ["non-hex 24 characters", "z".repeat(24)],
    ["an empty string", ""],
    ["a number", 42],
    ["null", null],
    ["undefined", undefined],
    ["an object", { toString: () => A }],
  ])("rejects the whole list for %s", (_label, bad) => {
    expect(normalizeShareIds([A, bad])).toBeNull();
  });

  it.each([A, 42, null, undefined, { length: 1, 0: A }])("rejects the non-array %p", (raw) => {
    expect(normalizeShareIds(raw)).toBeNull();
  });
});
