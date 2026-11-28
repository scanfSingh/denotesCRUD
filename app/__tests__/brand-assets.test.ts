import fs from "fs";
import path from "path";
import { BOWL_PATH, LOGO_GEOMETRY } from "@/lib/brand/logo";

const root = path.join(__dirname, "..", "..");
const read = (rel: string) => fs.readFileSync(path.join(root, rel));
const text = (rel: string) => read(rel).toString("utf8");

describe("static SVG icons", () => {
  it.each(["app/icon.svg", "app/apple-icon.svg", "public/icon.svg"])("%s has no <text> and the bowl path", (f) => {
    const s = text(f);
    expect(s).not.toContain("<text");
    expect(s).toContain(BOWL_PATH);
  });

  it("apple-icon is full-bleed (no rx on the tile)", () => {
    const rect = text("app/apple-icon.svg").match(/<rect width="180"[^>]*>/);
    expect(rect).not.toBeNull();
    expect(rect![0]).not.toMatch(/\brx=/);
  });

  it("public/icon.svg equals app/icon.svg", () => {
    expect(text("public/icon.svg")).toBe(text("app/icon.svg"));
  });

  it("icon.svg uses compact geometry and apple-icon uses detailed geometry", () => {
    const icon = text("app/icon.svg");
    expect(icon).toContain(LOGO_GEOMETRY.compact.penPath);
    expect(icon).toContain(`stroke-width="${LOGO_GEOMETRY.compact.bowlStrokeWidth}"`);
    expect(icon).not.toContain("#C4B5FD");
    const apple = text("app/apple-icon.svg");
    expect(apple).toContain(LOGO_GEOMETRY.detailed.penPath);
    expect(apple).toContain(`stroke-width="${LOGO_GEOMETRY.detailed.bowlStrokeWidth}"`);
    expect(apple).toContain("#C4B5FD");
  });
});

describe("favicon.ico", () => {
  it.each(["app/favicon.ico", "public/favicon.ico"])("%s has 16/32/48 images", (f) => {
    const b = read(f);
    expect(Array.from(b.subarray(0, 4))).toEqual([0, 0, 1, 0]);
    expect(b.readUInt16LE(4)).toBe(3);
    const sizes = [0, 1, 2].map((i) => b.readUInt8(6 + i * 16));
    expect(sizes).toEqual([16, 32, 48]);
  });

  it("app and public copies are identical", () => {
    expect(read("app/favicon.ico").equals(read("public/favicon.ico"))).toBe(true);
  });
});

describe("PNG icons", () => {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  it.each([
    ["public/icons/icon-192.png", 192],
    ["public/icons/icon-512.png", 512],
    ["public/icons/icon-maskable-512.png", 512],
    ["public/apple-touch-icon.png", 180],
  ])("%s is a %ipx PNG", (f, px) => {
    const b = read(f);
    expect(Array.from(b.subarray(0, 8))).toEqual(sig);
    expect(b.readUInt32BE(16)).toBe(px);
    expect(b.readUInt32BE(20)).toBe(px);
  });
});

describe("manifest and layout", () => {
  const manifest = JSON.parse(text("public/manifest.json"));

  it("lists any and maskable PNG icons and the SVG", () => {
    const purposes = manifest.icons.map((i: { purpose?: string }) => i.purpose);
    expect(purposes).toContain("any");
    expect(purposes).toContain("maskable");
    expect(manifest.icons.map((i: { src: string }) => i.src)).toContain("/icon.svg");
  });

  it("every manifest icon src exists under public/", () => {
    for (const icon of manifest.icons as { src: string }[]) {
      expect(fs.existsSync(path.join(root, "public", icon.src))).toBe(true);
    }
  });

  it("layout references the apple-touch PNG", () => {
    expect(text("app/layout.tsx")).toContain("/apple-touch-icon.png");
  });
});

describe("generator script", () => {
  it("is wired as generate:brand and exists", () => {
    const pkg = JSON.parse(text("package.json"));
    expect(pkg.scripts["generate:brand"]).toBe("node scripts/generate-brand-assets.js");
    expect(fs.existsSync(path.join(root, "scripts/generate-brand-assets.js"))).toBe(true);
  });
});
