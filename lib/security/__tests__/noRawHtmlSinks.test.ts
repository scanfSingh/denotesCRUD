/** @jest-environment node */
import * as fs from "fs";
import * as path from "path";

const ROOT = path.resolve(__dirname, "../../..");
const SCAN_DIRS = ["app", "lib"];
const EXT = /\.(ts|tsx|js|jsx|mjs)$/;
const SKIP_DIR = new Set(["node_modules", "__tests__", ".next", "fixtures"]);
const SINK = /dangerouslySetInnerHTML|\.innerHTML\s*=|outerHTML|insertAdjacentHTML|document\.write|srcDoc|\.srcdoc\s*=/;

/** Allowlist: file (repo-relative) -> predicate on the offending line. */
const ALLOW: Record<string, (line: string) => boolean> = {
  "app/components/SafeHtml.tsx": (l) => l.includes("dangerouslySetInnerHTML={{ __html: sanitizeHtml(html) }}"),
  "app/layout.tsx": (l) => l.includes('dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\\\u003c") }}'),
};

export function findSinks(rel: string, source: string): string[] {
  const hits: string[] = [];
  source.split("\n").forEach((line, i) => {
    if (!SINK.test(line)) return;
    const allowed = ALLOW[rel];
    if (allowed && allowed(line)) return;
    hits.push(`${rel}:${i + 1}: ${line.trim()}`);
  });
  return hits;
}

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (!SKIP_DIR.has(entry.name)) walk(path.join(dir, entry.name), out);
    } else if (EXT.test(entry.name) && !/\.(test|spec)\.[jt]sx?$/.test(entry.name)) {
      out.push(path.join(dir, entry.name));
    }
  }
  return out;
}

const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), "utf8");

describe("no raw HTML sinks outside the allowlist", () => {
  const files = SCAN_DIRS.flatMap((d) => walk(path.join(ROOT, d)));

  it("scans a meaningful number of source files", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  it("finds no unlisted dangerouslySetInnerHTML / innerHTML= / outerHTML / insertAdjacentHTML / document.write", () => {
    const hits = files.flatMap((f) => findSinks(path.relative(ROOT, f).split(path.sep).join("/"), fs.readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });

  it("scanner self-test: reports offending strings and honours the allowlist", () => {
    expect(findSinks("app/x.tsx", "<div dangerouslySetInnerHTML={{ __html: x }} />")).toHaveLength(1);
    expect(findSinks("app/x.tsx", "el.innerHTML = x;")).toHaveLength(1);
    expect(findSinks("app/x.tsx", "el.outerHTML = x;")).toHaveLength(1);
    expect(findSinks("app/x.tsx", "el.insertAdjacentHTML('beforeend', x)")).toHaveLength(1);
    expect(findSinks("app/x.tsx", "document.write(x)")).toHaveLength(1);
    // the SafeHtml allowance is for the exact sanitised line only
    expect(findSinks("app/components/SafeHtml.tsx", "<div dangerouslySetInnerHTML={{ __html: html }} />")).toHaveLength(1);
    expect(findSinks("app/components/SafeHtml.tsx", read("app/components/SafeHtml.tsx"))).toEqual([]);
    // the layout allowance does not extend to other files
    expect(findSinks("app/other.tsx", read("app/layout.tsx"))).toHaveLength(1);
  });

  it("SafeHtml imports and calls sanitizeHtml", () => {
    const src = read("app/components/SafeHtml.tsx");
    expect(src).toMatch(/import \{ sanitizeHtml \} from "@\/lib\/security\/sanitizeHtml"/);
    expect(src).toContain("sanitizeHtml(html)");
  });

  it("both readers render descriptions through SafeHtml and import nothing raw", () => {
    for (const f of ["app/topics/components/TopicReader.tsx", "app/topics/components/SharedTopicReader.tsx"]) {
      const src = read(f);
      expect(src).toContain("<SafeHtml");
      expect(src).not.toContain("dangerouslySetInnerHTML");
    }
  });

  it("stripHtml output is never fed to a raw-HTML sink (no file combines them)", () => {
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      if (/\bstripHtml\b/.test(src)) expect(src).not.toMatch(/dangerouslySetInnerHTML|\.innerHTML\s*=/);
    }
  });
});

describe("JSON-LD exception in app/layout.tsx", () => {
  const src = read("app/layout.tsx");

  it('escapes "<" when serialising', () => {
    expect(src).toContain('JSON.stringify(jsonLd).replace(/</g, "\\\\u003c")');
  });

  it("is the only raw sink in the file", () => {
    expect(src.match(/dangerouslySetInnerHTML/g)).toHaveLength(1);
  });

  it("jsonLd is a static module-level constant with no env, params or request data", () => {
    const start = src.indexOf("const jsonLd");
    expect(start).toBeGreaterThan(-1);
    // module level: no indentation before the declaration
    expect(src.slice(src.lastIndexOf("\n", start) + 1, start)).toBe("");
    const end = src.indexOf("\n};", start);
    expect(end).toBeGreaterThan(start);
    const body = src.slice(start, end);
    expect(body).not.toMatch(/process\.env|params|searchParams|headers\(|cookies\(|session|await /);
  });
});
