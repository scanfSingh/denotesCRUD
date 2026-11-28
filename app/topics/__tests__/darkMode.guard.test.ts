import fs from "fs";
import path from "path";

const root = path.resolve(__dirname, "..");
const files = [
  ...fs
    .readdirSync(path.join(root, "components"))
    .filter((f) => f.endsWith(".tsx") || f.endsWith(".ts"))
    .map((f) => path.join(root, "components", f)),
  path.join(root, "TopicsEditView.tsx"),
  path.join(root, "TopicsReadView.tsx"),
  path.join(root, "TopicsModeToggle.tsx"),
];

const LIGHT = [/^bg-white$/, /^bg-gray-(50|100)$/, /^text-gray-9\d\d$/, /^text-gray-[67]00$/, /^border-gray-(100|200|300)$/];

// Every string/template literal that holds a light-only utility must also hold a dark: utility.
function literals(source: string): string[] {
  return source.match(/"(?:[^"\\\n]|\\.)*"|`(?:[^`\\]|\\.)*`/g) ?? [];
}

describe("topics UI guards", () => {
  it("finds the source files", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(files.map((f) => [path.relative(root, f), f]))("%s: light classes have a dark: pair", (_name, file) => {
    const offenders: string[] = [];
    for (const lit of literals(fs.readFileSync(file, "utf8"))) {
      const tokens = lit.replace(/^["`]|["`]$/g, "").split(/\s+/);
      const hasDark = tokens.some((t) => t.startsWith("dark:"));
      const light = tokens.filter((t) => LIGHT.some((re) => re.test(t)));
      if (light.length > 0 && !hasDark) offenders.push(`${light.join(" ")} in ${lit.slice(0, 80)}`);
    }
    expect(offenders).toEqual([]);
  });

  it.each(files.map((f) => [path.relative(root, f), f]))("%s: no clickable div without a role", (_name, file) => {
    const source = fs.readFileSync(file, "utf8");
    expect(source).not.toMatch(/<div\s+onClick/);
    const tags = source.match(/<(div|span)\b[^>]*onClick[^>]*>/g) ?? [];
    expect(tags.filter((tag) => !/role=/.test(tag))).toEqual([]);
  });

  it("uses no hard-coded mockup hex colours in class names", () => {
    for (const file of files) {
      const source = fs.readFileSync(file, "utf8");
      expect(source).not.toMatch(/(bg|text|border)-\[#[0-9a-fA-F]{3,8}\]/);
    }
  });

  it("applies focus-visible rings and no max-w-7xl wrapper", () => {
    for (const file of files) {
      expect(fs.readFileSync(file, "utf8")).not.toContain("max-w-7xl");
    }
    expect(fs.readFileSync(path.join(root, "components", "styles.ts"), "utf8")).toContain("focus-visible:ring-2");
  });
});
