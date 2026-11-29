import { maskEmail } from "../maskEmail";

describe("maskEmail", () => {
  it("keeps public provider domains and masks the local part", () => {
    expect(maskEmail("john.doe@gmail.com")).toBe("j***@gmail.com");
  });

  it("masks the first label of custom domains", () => {
    expect(maskEmail("jane@acme-corp.co.uk")).toBe("j***@a***.co.uk");
    expect(maskEmail("x@localhost")).toBe("***@l***");
  });

  it("fully masks local parts of 1 or 2 characters", () => {
    expect(maskEmail("a@gmail.com")).toBe("***@gmail.com");
    expect(maskEmail("ab@gmail.com")).toBe("***@gmail.com");
  });

  it("drops plus-tags, lowercases and trims", () => {
    expect(maskEmail("jo+news@gmail.com")).toBe("j***@gmail.com");
    expect(maskEmail("John@GMAIL.com")).toBe("j***@gmail.com");
    expect(maskEmail("  john@gmail.com  ")).toBe("j***@gmail.com");
    expect(maskEmail("+tag@gmail.com")).toBe("***@gmail.com");
  });

  it("masks by code point without breaking surrogate pairs", () => {
    expect(maskEmail("😀bc@gmail.com")).toBe("😀***@gmail.com");
    expect(maskEmail("élan@x.com")).toBe("é***@x***.com");
  });

  it("returns empty string for non-strings and blanks", () => {
    expect(maskEmail(null)).toBe("");
    expect(maskEmail(undefined)).toBe("");
    expect(maskEmail("")).toBe("");
    expect(maskEmail("  ")).toBe("");
    expect(maskEmail(42 as unknown as string)).toBe("");
  });

  it("returns *** for invalid input and never echoes it", () => {
    for (const input of ["nope", "@x.com", "a@", "a@."]) {
      expect(maskEmail(input)).toBe("***");
      expect(maskEmail(input)).not.toBe(input);
    }
  });

  it("splits at the last @", () => {
    expect(maskEmail("weird@name@gmail.com")).toBe("w***@gmail.com");
  });
});
