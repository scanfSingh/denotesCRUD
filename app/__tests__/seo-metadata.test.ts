import * as fs from "fs";
import * as path from "path";

jest.mock("next/font/google", () => ({ Instrument_Sans: () => ({ variable: "v", className: "c" }) }));
jest.mock("@vercel/analytics/react", () => ({ Analytics: () => null }));
jest.mock("@/styles/globals.css", () => ({}), { virtual: true });
jest.mock("@/app/providers", () => ({ __esModule: true, default: () => null }));
jest.mock("@/app/components/home/HomeClient", () => ({ __esModule: true, default: () => null }));
jest.mock("@/lib/auth", () => ({ auth: jest.fn() }));
jest.mock("@/lib/privacy/settings", () => ({ getPublishedPrivacy: jest.fn(async () => null) }));
let mockInterview = true;
jest.mock("@/app/feature-flags-actions", () => ({
  getAllFeatureFlags: jest.fn(async () => ({ interview: { enabled: mockInterview } })),
}));

import { metadata as rootMetadata } from "@/app/layout";
import { generateMetadata } from "@/app/page";

const ROOT = path.resolve(__dirname, "../..");

function files(dir: string): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) return e.name === "__tests__" ? [] : files(full);
    return /\.(tsx?|json)$/.test(e.name) ? [full] : [];
  });
}

beforeEach(() => {
  mockInterview = true;
});

describe("indexing is opt-in", () => {
  it("root metadata is noindex and has no canonical", () => {
    expect(rootMetadata.robots).toEqual({ index: false, follow: true });
    expect(rootMetadata.alternates).toBeUndefined();
    expect(rootMetadata.openGraph).not.toHaveProperty("url");
  });

  it("no route file opts in by itself", () => {
    const optIn = files(path.join(ROOT, "app")).filter((f) => /index:\s*true/.test(fs.readFileSync(f, "utf8")));
    expect(optIn).toEqual([]);
  });

  it("home is indexable with the site root as canonical", async () => {
    const meta = await generateMetadata();
    expect(meta.robots).toMatchObject({ index: true, follow: true });
    expect(meta.alternates).toEqual({ canonical: "https://denotes.co.in" });
  });
});

describe("home titles and share tags", () => {
  it.each([true, false])("mentions mock interviews only when interviews are on (%s)", async (on) => {
    mockInterview = on;
    const meta = await generateMetadata();
    const { absolute } = meta.title as { absolute: string };
    expect(absolute.match(/denotes/g)).toHaveLength(1);
    expect(absolute).toMatch(/job/i);
    expect(/mock interview/i.test(`${absolute} ${meta.description}`)).toBe(on);
  });

  it("uses /opengraph-image for Open Graph and Twitter", async () => {
    const meta = await generateMetadata();
    expect(meta.openGraph).toMatchObject({ siteName: "denotes", images: [{ url: "/opengraph-image" }] });
    expect(meta.twitter).toMatchObject({ card: "summary_large_image", images: ["/opengraph-image"] });
  });

  it("nothing references the missing og-image.png", () => {
    const hits = [...files(path.join(ROOT, "app")), ...files(path.join(ROOT, "lib")), path.join(ROOT, "public/manifest.json")].filter(
      (f) => fs.readFileSync(f, "utf8").includes("og-image.png")
    );
    expect(hits).toEqual([]);
  });

  it("invite title carries no brand of its own", () => {
    expect(fs.readFileSync(path.join(ROOT, "app/invite/[token]/page.tsx"), "utf8")).toContain('title: "Invitation",');
  });
});
