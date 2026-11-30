/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "../../..");
const ADMIN = path.join(ROOT, "app/admin");
const EXT = /\.(ts|tsx|js|jsx)$/;

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.isDirectory()) {
      if (e.name !== "__tests__") walk(path.join(dir, e.name), out);
    } else if (EXT.test(e.name) && !/\.(test|spec)\./.test(e.name)) {
      out.push(path.join(dir, e.name));
    }
  }
  return out;
}

const FORBIDDEN: [string, RegExp][] = [
  ["rounded-full", /rounded-full/],
  ["<nav element", /<nav[\s>]/],
  ["gradient utilities", /bg-gradient|(^|[\s"'`:])(from|via|to)-(indigo|blue|purple|slate|red|green)-\d/],
  ["text-slate-500/600", /text-slate-(500|600)/],
  ["indigo/blue/purple 50/200/600", /(text|bg|border)-(indigo|blue|purple)-(50|200|600)(?!\d)/],
  ["red/green text 500/600/800", /text-(red|green)-(500|600|800)(?!\d)/],
  ["red/green bg 50", /bg-(red|green)-50(?!\d)/],
  ["border-red-500", /border-red-500(?!\d)/],
  ["ring colour utilities", /ring-(indigo|blue)-500/],
  ["focus ring styling", /focus:ring/],
  ["console calls", /console\./],
  ["raw HTML sinks", /dangerouslySetInnerHTML|\.innerHTML\s*=|outerHTML|insertAdjacentHTML|document\.write|srcDoc/],
];

const files = walk(ADMIN);

describe("app/admin is mono-safe and sink-free (static scan)", () => {
  it("scans the admin tree", () => {
    expect(files.length).toBeGreaterThan(10);
  });

  it.each(FORBIDDEN)("no %s", (_name, re) => {
    const hits = files.flatMap((f) =>
      fs
        .readFileSync(f, "utf8")
        .split("\n")
        .map((line, i) => ({ line, i }))
        .filter(({ line }) => re.test(line))
        .map(({ line, i }) => `${path.relative(ROOT, f)}:${i + 1}: ${line.trim()}`)
    );
    expect(hits).toEqual([]);
  });

  it("interactive styling uses focus-visible outline", () => {
    const ui = fs.readFileSync(path.join(ADMIN, "components/ui.ts"), "utf8");
    expect(ui).toMatch(/focus-visible:outline/);
  });

  it("page.tsx exists and does not mention topics-view", () => {
    const src = fs.readFileSync(path.join(ADMIN, "page.tsx"), "utf8");
    expect(src).not.toContain("topics-view");
  });

  it("does not interpolate emails into logger calls", () => {
    const hits = files.filter((f) => /logError|logger\./.test(fs.readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });
});
