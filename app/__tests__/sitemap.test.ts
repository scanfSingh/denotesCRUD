import sitemap from "@/app/sitemap";

describe("sitemap", () => {
  it("no longer lists /shared-topics", () => {
    expect(sitemap().some((e) => e.url.includes("/shared-topics"))).toBe(false);
  });
});
