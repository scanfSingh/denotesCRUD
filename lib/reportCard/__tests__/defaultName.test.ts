/** @jest-environment node */
import { linkChangesFor, slugShowsMoreThan } from "../link";
import { FALLBACK_NAME, formatDisplayName } from "../snapshot";
import type { NameFormat } from "../types";

const FORMATS: NameFormat[] = ["full", "first-last-initial", "first"];
const ADDRESS = "ada@example.com";
const slug = "ada-example-com-abcdefghi";

describe("default name", () => {
  it.each(FORMATS)("is shown for a profile name in the form of an email address (%s)", (format) => {
    expect(formatDisplayName(ADDRESS, format)).toBe(FALLBACK_NAME);
  });
  it("is shown when the chosen part of the name has that form", () => {
    expect(formatDisplayName(`${ADDRESS} Lovelace`, "first")).toBe(FALLBACK_NAME);
  });
  it.each(["full", "first-last-initial"] as const)("is shown when one word of the name has that form (%s)", (format) => {
    expect(formatDisplayName(`${ADDRESS} Lovelace`, format)).toBe(FALLBACK_NAME);
    expect(slugShowsMoreThan({ slug: "ada-example-com-l-abcdefghi", displayName: `${ADDRESS} L.`, nameFormat: format })).toBe(true);
  });
  it("does not replace other names", () => {
    expect(formatDisplayName("Ada @ Work", "full")).toBe("Ada @ Work");
  });
  it.each(FORMATS)("a stored card named by an address gets a new link (%s)", (nameFormat) => {
    expect(slugShowsMoreThan({ slug, displayName: ADDRESS, nameFormat })).toBe(true);
    expect(slugShowsMoreThan({ slug, cardName: ADDRESS, displayName: "Ada Lovelace", nameFormat })).toBe(true);
    expect(linkChangesFor({ slug, displayName: ADDRESS }, "Ada Lovelace")).toEqual(FORMATS);
  });
});
