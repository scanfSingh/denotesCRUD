import fs from "fs";
import path from "path";

let captured: { element: unknown; opts: unknown } | null = null;
jest.mock("next/og", () => ({
  ImageResponse: class {
    constructor(element: unknown, opts: unknown) {
      captured = { element, opts };
    }
  },
}));

import Image, { size } from "@/app/opengraph-image";

function collect(node: unknown, out: { types: string[]; texts: string[] }) {
  if (node == null || typeof node === "boolean") return;
  if (typeof node === "string" || typeof node === "number") {
    out.texts.push(String(node));
    return;
  }
  if (Array.isArray(node)) return node.forEach((n) => collect(n, out));
  const el = node as { type: unknown; props?: { children?: unknown } };
  if (typeof el.type === "string") out.types.push(el.type);
  collect(el.props?.children, out);
}

describe("opengraph-image", () => {
  it("is 1200x630 and renders the mark beside the wordmark", async () => {
    expect(size).toEqual({ width: 1200, height: 630 });
    await Image();
    expect(captured).not.toBeNull();
    const out = { types: [] as string[], texts: [] as string[] };
    collect(captured!.element, out);
    expect(out.types).toContain("svg");
    expect(out.types).toContain("path");
    expect(out.types).not.toContain("text");
    expect(out.texts).toContain("denotes");
    expect(captured!.opts).toMatchObject({ width: 1200, height: 630 });
  });

  it("imports the shared geometry", () => {
    const src = fs.readFileSync(path.join(__dirname, "..", "opengraph-image.tsx"), "utf8");
    expect(src).toContain("@/lib/brand/logo");
  });
});
