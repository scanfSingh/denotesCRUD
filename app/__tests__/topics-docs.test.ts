import { readFileSync } from "fs";
import { join } from "path";
import sitemap from "@/app/sitemap";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

describe("merged topics page: sitemap and docs", () => {
  it("sitemap has /topics but no /topics-view", () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls.some((u) => u.endsWith("/topics"))).toBe(true);
    expect(urls.some((u) => u.includes("/topics-view"))).toBe(false);
  });

  it("FEATURE_FLAGS.md has no NAV_TOPICS_VIEW row and documents the viewPage flag", () => {
    const doc = read("FEATURE_FLAGS.md");
    expect(doc).not.toMatch(/\|\s*`NEXT_PUBLIC_FF_NAV_TOPICS_VIEW`/);
    expect(doc).toMatch(/\|\s*`NEXT_PUBLIC_FF_TOPICS_VIEW`/);
  });

  it("SKILL.md layout line mentions the topics modes", () => {
    expect(read(".claude/skills/denotes-project/SKILL.md")).toContain(
      "topics (edit + read-only modes; /topics-view redirects)"
    );
  });

  it("docs and scripts no longer use /topics-view as a separate route", () => {
    ["RAG_CHAT_SETUP.md", "scripts/ingest-rag-content.js", "docs/LLD.md", "app/admin/page.tsx"].forEach((f) => {
      expect(read(f)).not.toContain("topics-view");
    });
  });
});
