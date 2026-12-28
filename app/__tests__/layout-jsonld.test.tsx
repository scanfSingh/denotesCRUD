import * as fs from "fs";
import * as path from "path";

const read = (rel: string) => fs.readFileSync(path.resolve(__dirname, "..", rel), "utf8");

describe("root layout", () => {
  it("renders no JSON-LD or raw HTML, so signed-in pages carry none", () => {
    const src = read("layout.tsx");
    expect(src).not.toContain("ld+json");
    expect(src).not.toContain("JsonLd");
    expect(src).not.toContain("dangerouslySetInnerHTML");
  });
});
