import { parseSingleEmail } from "../emailAddress";

const label = (n: number) => "a".repeat(n);

describe("parseSingleEmail", () => {
  it.each([
    ["simple", "a@b.co"],
    ["plus tag", "first.last+notes@example.com"],
    ["mixed case", "Ada.Lovelace@Example.COM"],
    ["apostrophe", "o'brien@example.ie"],
    ["all atext symbols", "a!#$%&'*+-/=?^_`{|}~z@example.com"],
    ["dots anywhere", ".first..last.@example.com"],
    ["long real domain", "info@llanfairpwllgwyngyllgogerychwyrndrobwllllantysiliogogogoch.co.uk"],
    ["many labels", "a@mail.dept.college.university.ac.in"],
    ["Unicode local part", "jörg@example.de"],
    ["Devanagari address", "संपर्क@उदाहरण.भारत"],
    ["Tamil domain", "user@எடுத்துக்காட்டு.இந்தியா"],
    ["Bengali domain", "user@উদাহরণ.ভারত"],
    ["punycode domain", "user@xn--p1b6ci4b4b3a.xn--h2brj9c"],
    ["decomposed accent", "jo\u0308rg@example.de"],
    ["64 character local part", `${label(64)}@example.com`],
    ["63 character label", `a@${label(63)}.com`],
    ["254 characters", `${label(64)}@${label(63)}.${label(63)}.${label(61)}`],
  ])("accepts %s unchanged", (_n, value) => {
    expect(parseSingleEmail(value)).toBe(value);
  });

  it("trims surrounding whitespace and preserves case", () => {
    expect(parseSingleEmail("  Ada+Tag@Example.com \n")).toBe("Ada+Tag@Example.com");
  });

  it.each([
    ["undefined", undefined],
    ["null", null],
    ["number", 42],
    ["array", ["a@b.co"]],
    ["object", { $ne: null }],
  ])("returns null for a non-string: %s", (_n, value) => {
    expect(parseSingleEmail(value)).toBeNull();
  });

  it.each([
    ["empty", ""],
    ["blank", "   "],
    ["no at sign", "plain"],
    ["no local part", "@b.co"],
    ["no domain", "a@"],
    ["one-label domain", "a@b"],
    ["empty label", "a@b..co"],
    ["leading dot in domain", "a@.b.co"],
    ["trailing dot in domain", "a@b.co."],
    ["leading hyphen", "a@-b.co"],
    ["trailing hyphen", "a@b-.co"],
    ["underscore in domain", "a@b_c.co"],
    ["comma list", "a@b.co,c@d.co"],
    ["comma and space list", "a@b.co, c@d.co"],
    ["semicolon list", "a@b.co;c@d.co"],
    ["space list", "a@b.co c@d.co"],
    ["newline list", "a@b.co\nc@d.co"],
    ["comma in local part", "a,c@d.co"],
    ["semicolon in local part", "a;c@d.co"],
    ["colon in local part", "group:a@b.co"],
    ["two at signs", "a@b@c.co"],
    ["angle brackets", "<a@b.co>"],
    ["display name", "Ada <a@b.co>"],
    ["round brackets", "a(x)@b.co"],
    ["square brackets", "a@[127.0.0.1]"],
    ["quotes", '"a"@b.co'],
    ["backslash", "a\\b@c.co"],
    ["inner space", "a b@c.co"],
    ["inner tab", "a\t@c.co"],
    ["no-break space", "a\u00a0b@c.co"],
    ["line separator", "a\u2028b@c.co"],
    ["control character", "a@b.co\u0000"],
    ["zero-width space", "a\u200bb@c.co"],
    ["ideographic full stop", "a@b\u3002co"],
    ["65 character local part", `${label(65)}@example.com`],
    ["64 character label", `a@${label(64)}.com`],
    ["255 characters", `${label(64)}@${label(63)}.${label(63)}.${label(62)}`],
    ["local part over 64 UTF-16 units", `${"\u{20000}".repeat(33)}@example.com`],
    ["label over 63 UTF-16 units", `a@${"\u{20000}".repeat(32)}.com`],
  ])("returns null for %s", (_n, value) => {
    expect(parseSingleEmail(value)).toBeNull();
  });

  it.each([
    ["fullwidth comma", "a\uff0cc@d.co"],
    ["fullwidth at sign", "a\uff20b@c.co"],
    ["fullwidth hyphen at a label edge", "a@b\uff0d.co"],
    ["letter that expands past the label length", `a@${"\ufdfa".repeat(10)}.com`],
    ["letter with a compatibility space", "a\ufdfa@b.co"],
    ["letter that expands past the local length", `${"\ufb03".repeat(22)}@b.co`],
  ])("returns null when the NFKC form is not one address: %s", (_n, value) => {
    expect(parseSingleEmail(value)).toBeNull();
  });

  it("returns the entered value, not its NFKC form", () => {
    expect(parseSingleEmail("\uff41@b.co")).toBe("\uff41@b.co");
  });

  it("returns null for over-long raw input, even when it is mostly whitespace", () => {
    expect(parseSingleEmail(`${" ".repeat(506)}a@b.co`)).toBe("a@b.co");
    expect(parseSingleEmail(`${" ".repeat(507)}a@b.co`)).toBeNull();
    expect(parseSingleEmail("a@".repeat(1_000_000))).toBeNull();
    expect(parseSingleEmail(`${label(5_000_000)}@b.co`)).toBeNull();
  });
});
