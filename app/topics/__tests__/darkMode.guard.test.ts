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

  it("covers the v2 components and none of the deleted ones", () => {
    const names = files.map((f) => path.basename(f));
    ["TopicNavigator.tsx", "TopicReader.tsx", "InfoDrawer.tsx", "TopicList.tsx", "LinkedChips.tsx", "ListControls.tsx"].forEach((n) =>
      expect(names).toContain(n)
    );
    ["ContextColumn.tsx", "CardGrid.tsx", "TopicCard.tsx", "ReadToolbar.tsx", "SubjectRail.tsx", "ReadingPane.tsx"].forEach((n) =>
      expect(names).not.toContain(n)
    );
  });

  it("removed components are gone from disk and nothing under app/topics imports them", () => {
    const removed = ["ContextColumn", "CardGrid", "TopicCard", "ReadToolbar", "SubjectRail", "ReadingPane"];
    removed.forEach((n) => expect(fs.existsSync(path.join(root, "components", `${n}.tsx`))).toBe(false));
    const all: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (/\.(tsx?|ts)$/.test(entry.name) && entry.name !== "darkMode.guard.test.ts") all.push(full);
      }
    };
    walk(root);
    const offenders = all.filter((f) => {
      const src = fs.readFileSync(f, "utf8");
      return removed.some((n) => new RegExp(`from\\s+["'][^"']*/${n}["']`).test(src) || new RegExp(`import\\(["'][^"']*/${n}["']\\)`).test(src));
    });
    expect(offenders).toEqual([]);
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
