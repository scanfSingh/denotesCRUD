/** @jest-environment node */
import { readFileSync } from "node:fs";
import { join } from "node:path";

const root = join(__dirname, "..", "..");
const read = (f: string) => readFileSync(join(root, f), "utf8");

describe("repo exclusions for backend/ and infra/", () => {
  it("tsconfig excludes backend and infra", () => {
    const cfg = JSON.parse(read("tsconfig.json"));
    expect(cfg.exclude).toEqual(expect.arrayContaining(["backend", "infra"]));
  });

  it("jest config ignores backend and infra", () => {
    const src = read("jest.config.ts");
    expect(src).toMatch(/testPathIgnorePatterns:[^\]]*<rootDir>\/backend\/[^\]]*<rootDir>\/infra\//);
    expect(src).toMatch(/modulePathIgnorePatterns:[^\]]*<rootDir>\/backend\/[^\]]*<rootDir>\/infra\//);
  });

  it(".vercelignore lists both", () => {
    const lines = read(".vercelignore").split("\n").map((l) => l.trim());
    expect(lines).toEqual(expect.arrayContaining(["backend", "infra"]));
  });

  it(".vercelignore lists .github and no longer render.yaml", () => {
    const lines = read(".vercelignore").split("\n").map((l) => l.trim());
    expect(lines).toContain(".github");
    expect(lines).not.toContain("render.yaml");
  });

  it(".gitignore covers build output", () => {
    const g = read(".gitignore");
    for (const p of ["backend/build", "backend/.gradle", "infra/node_modules", "infra/cdk.out"]) {
      expect(g).toContain(p);
    }
  });
});
