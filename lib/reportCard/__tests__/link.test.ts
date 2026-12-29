import { linkChangesFor, slugShowsMoreThan } from "../link";
import type { NameFormat } from "../types";

const S = "abcdefghi";
type Row = [string, NameFormat | undefined, string, NameFormat, boolean];

describe("slugShowsMoreThan", () => {
  it.each<Row>([
    // Ada Lovelace
    [`ada-lovelace-${S}`, "full", "Ada L.", "first-last-initial", true],
    [`ada-lovelace-${S}`, "full", "Ada", "first", true],
    [`ada-lovelace-${S}`, undefined, "Ada L.", "first-last-initial", true],
    [`ada-lovelace-${S}`, undefined, "Ada", "first", true],
    [`ada-lovelace-${S}`, undefined, "Ada Lovelace", "full", false],
    [`ada-l-${S}`, undefined, "Ada L.", "first-last-initial", false],
    [`ada-l-${S}`, "first-last-initial", "Ada", "first", true],
    [`ada-l-${S}`, "first-last-initial", "Ada Lovelace", "full", false],
    // One-word name
    [`ada-${S}`, "full", "Ada", "full", false],
    [`ada-${S}`, "full", "Ada", "first-last-initial", false],
    [`ada-${S}`, "full", "Ada", "first", false],
    // Name whose first part has no slug characters
    [`smith-${S}`, "full", "李", "first", true],
    [`candidate-${S}`, "full", "李", "first", false],
    // Profile name changed since the link was made
    [`ada-l-${S}`, "first-last-initial", "Grace H.", "first-last-initial", false],
    [`ada-l-${S}`, "first-last-initial", "Grace", "first", true],
    // Slugs of another shape
    ["nosuffix", "full", "Ada", "first", true],
    ["nosuffix", undefined, "Ada", "full", false],
  ])("%s (%s), shown as %s (%s): %s", (slug, slugNameFormat, displayName, nameFormat, expected) => {
    expect(slugShowsMoreThan({ slug, slugNameFormat, displayName, nameFormat })).toBe(expected);
  });

  it("compares names at the 24 character cap", () => {
    const long = "Wolfeschlegelsteinhausenbergerdorff Smith";
    const slug = `wolfeschlegelsteinhausen-${S}`;
    expect(slugShowsMoreThan({ slug, slugNameFormat: "full", displayName: long.split(" ")[0], nameFormat: "first" })).toBe(false);
  });
});

describe("linkChangesFor", () => {
  it("is empty without a card", () => {
    expect(linkChangesFor(null, "Ada Lovelace")).toEqual([]);
  });
  it("lists the formats that need a new link, widest first", () => {
    expect(linkChangesFor({ slug: `ada-lovelace-${S}` }, "Ada Lovelace")).toEqual(["first-last-initial", "first"]);
    expect(linkChangesFor({ slug: `ada-l-${S}`, slugNameFormat: "first-last-initial" }, "Ada Lovelace")).toEqual(["first"]);
    expect(linkChangesFor({ slug: `ada-${S}`, slugNameFormat: "first" }, "Ada Lovelace")).toEqual([]);
  });
  it("uses the current profile name", () => {
    expect(linkChangesFor({ slug: `ada-l-${S}`, slugNameFormat: "first-last-initial" }, "Grace Hopper")).toEqual(["first"]);
    expect(linkChangesFor({ slug: `ada-${S}`, slugNameFormat: "full" }, null)).toEqual(["first-last-initial", "first"]);
  });
});
