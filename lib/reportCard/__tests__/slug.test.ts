import { generateSlug, slugify, slugNamePart } from "../slug";

describe("slug", () => {
  it("slugifies names", () => {
    expect(slugify("Ada Lovelace")).toBe("ada-lovelace");
    expect(slugify("Zoë  O'Neil!")).toBe("zoe-o-neil");
    expect(slugify("")).toBe("");
  });
  it("has a name prefix plus random suffix and two slugs differ", () => {
    const a = generateSlug("Ada Lovelace");
    const b = generateSlug("Ada Lovelace");
    expect(a).toMatch(/^ada-lovelace-[a-z2-7]{9}$/);
    expect(a).not.toBe(b);
  });
  it("falls back when the name has no usable characters", () => {
    expect(generateSlug("日本")).toMatch(/^candidate-[a-z2-7]{9}$/);
  });
  it("reads the name part back from a slug", () => {
    expect(slugNamePart("ada-abcdefghi")).toBe("ada");
    expect(slugNamePart("ada-lovelace-abcdefg27")).toBe("ada-lovelace");
    expect(slugNamePart(generateSlug("Wolfeschlegelsteinhausenbergerdorff"))).toBe("wolfeschlegelsteinhausen");
  });
  it.each(["", "ada", "abcdefghi", "-abcdefghi", "ada-abcdefgh", "ada-abcdefgh1", "ada--x-abcdefghi", "Ada-abcdefghi", "ada-abcdefghi\n", `${"a".repeat(71)}-abcdefghi`])(
    "has no name part for %j",
    (slug) => {
      expect(slugNamePart(slug)).toBeNull();
    }
  );
});
