/** @jest-environment node */
import fs from "fs";
import path from "path";

const root = path.resolve(__dirname, "../..");
const read = (p: string) => fs.readFileSync(path.join(root, p), "utf8");

describe("reliability-cleanup docs", () => {
  it("LAUNCH_PLAN Day 3 is done and mentions /crud", () => {
    const row = read("specs/LAUNCH_PLAN.md").split("\n").find((l) => l.includes("`reliability-cleanup`"))!;
    expect(row.trim().endsWith("done |")).toBe(true);
    expect(row).toContain("/crud");
  });
  it("QUICK_START has no whisper download steps", () => {
    const s = read("QUICK_START.md");
    expect(s).not.toContain("download-whisper");
    expect(s).not.toContain("whisper-node download");
  });
  it("SKILL.md does not mention whisper-node", () => {
    expect(read(".claude/skills/denotes-project/SKILL.md")).not.toContain("whisper-node");
  });
  it("obsolete whisper docs are deleted", () => {
    expect(fs.existsSync(path.join(root, "SETUP_WHISPER.md"))).toBe(false);
    expect(fs.existsSync(path.join(root, "MODEL_DOWNLOAD.md"))).toBe(false);
  });
});
