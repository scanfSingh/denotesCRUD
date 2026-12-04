/** @jest-environment node */
import fs from "fs";
import path from "path";

const root = path.resolve(__dirname, "../..");

describe("legacy pages removed", () => {
  it.each(["app/inventory", "app/families", "app/app-demo"])("%s is gone", (p) => {
    expect(fs.existsSync(path.join(root, p))).toBe(false);
  });
  it("keeps /crud", () => {
    expect(fs.existsSync(path.join(root, "app/crud/page.tsx"))).toBe(true);
  });
});
