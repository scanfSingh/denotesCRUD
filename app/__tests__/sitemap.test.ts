import sitemap from "@/app/sitemap";

describe("sitemap", () => {
  it("no longer lists /shared-topics", () => {
    expect(sitemap().some((e) => e.url.includes("/shared-topics"))).toBe(false);
  });

  it("drops /app-demo and keeps /crud", () => {
    const urls = sitemap().map((e) => e.url);
    expect(urls.some((u) => u.includes("/app-demo"))).toBe(false);
    expect(urls.some((u) => u.endsWith("/crud"))).toBe(true);
  });
});
