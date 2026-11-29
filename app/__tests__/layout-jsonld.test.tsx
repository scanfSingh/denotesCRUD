import * as fs from "fs";
import * as path from "path";
import type { ReactElement } from "react";

jest.mock("next/font/google", () => ({
  Instrument_Sans: () => ({ variable: "v", className: "c" }),
}));
jest.mock("@vercel/analytics/react", () => ({ Analytics: () => null }));
jest.mock("@/styles/globals.css", () => ({}), { virtual: true });
jest.mock("../providers", () => ({ __esModule: true, default: () => null }));
jest.mock("../feature-flags-actions", () => ({ getAllFeatureFlags: jest.fn().mockResolvedValue({}) }));

import RootLayout from "../layout";

/** Find the ld+json <script> element in the rendered (unmounted) element tree. */
function findLdScript(node: unknown): ReactElement<{ type?: string; dangerouslySetInnerHTML?: { __html: string } }> | null {
  if (!node || typeof node !== "object") return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const f = findLdScript(n);
      if (f) return f;
    }
    return null;
  }
  const el = node as ReactElement<{ type?: string; children?: unknown }>;
  if (el.type === "script" && el.props?.type === "application/ld+json") return el as never;
  return findLdScript(el.props?.children);
}

describe("root layout JSON-LD", () => {
  it("contains no aggregateRating or review data, and keeps the rest", async () => {
    const tree = await RootLayout({ children: null });
    const script = findLdScript(tree);
    expect(script).not.toBeNull();
    const raw = script!.props.dangerouslySetInnerHTML!.__html;
    const data = JSON.parse(raw);
    expect(data).not.toHaveProperty("aggregateRating");
    expect(data).not.toHaveProperty("review");
    expect(raw).not.toMatch(/aggregaterating|"review"|ratingValue|ratingCount|reviewRating/i);
    expect(raw).not.toContain("<");
    expect(data["@type"]).toBe("WebApplication");
    expect(data.offers).toEqual({ "@type": "Offer", price: "0", priceCurrency: "USD" });
    expect(data.featureList).toHaveLength(6);
    expect(data.screenshot).toBe("/og-image.png");
  });

  it("still escapes '<' and uses the single allowlisted sink line", () => {
    const src = fs.readFileSync(path.resolve(__dirname, "../layout.tsx"), "utf8");
    expect(src).toContain('dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\\\u003c") }}');
    expect(src.match(/dangerouslySetInnerHTML/g)).toHaveLength(1);
    expect(src).not.toMatch(/aggregateRating|AggregateRating/);
  });
});
