/** @jest-environment node */
import fs from "fs";
import path from "path";

const root = path.resolve(__dirname, "../..");
const BANNED = ["whisper-node", "fluent-ffmpeg", "ffmpeg-static"];

function walk(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name === ".next" || e.name === "__tests__") continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx|js|mjs)$/.test(e.name)) out.push(p);
  }
  return out;
}

describe("local whisper/ffmpeg removed", () => {
  it("package.json has no whisper or ffmpeg dependency or script", () => {
    const pkg = fs.readFileSync(path.join(root, "package.json"), "utf8");
    for (const b of [...BANNED, "download-whisper"]) expect(pkg).not.toContain(b);
  });

  it("no source file imports them", () => {
    const files = [...walk(path.join(root, "app")), ...walk(path.join(root, "lib"))];
    for (const f of files) {
      const src = fs.readFileSync(f, "utf8");
      for (const b of BANNED) expect(`${f}:${src.includes(b)}`).toBe(`${f}:false`);
    }
  });

  it("lib/whisper-fix.ts does not exist", () => {
    expect(fs.existsSync(path.join(root, "lib/whisper-fix.ts"))).toBe(false);
  });
});
