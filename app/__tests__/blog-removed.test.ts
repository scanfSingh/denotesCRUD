/**
 * @jest-environment node
 */
import fs from "fs";
import path from "path";

jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: {} }));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/rag/ingest", () => ({
  scheduleUserContentReindex: jest.fn(),
}));

const root = process.cwd();

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (["node_modules", ".next", ".git", "specs", "coverage"].includes(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|js|md)$/.test(entry.name) && !full.includes("__tests__")) out.push(full);
  }
  return out;
}

describe("blog feature removal", () => {
  it("has no blog route or API directories", () => {
    expect(fs.existsSync(path.join(root, "app/blog"))).toBe(false);
    expect(fs.existsSync(path.join(root, "app/api/blog"))).toBe(false);
  });

  it("exports no blog actions from app/actions", async () => {
    const actions = await import("@/app/actions");
    expect(Object.keys(actions).filter((k) => /blog/i.test(k))).toEqual([]);
  });

  it("has no blog flag env vars or routes referenced in source", () => {
    const pattern = /FF_BLOG|FF_NAV_BLOG|\/api\/blog|\/blog\b/;
    const offenders = walk(root).filter((f) => pattern.test(fs.readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
