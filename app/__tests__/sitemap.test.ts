import sitemap from "@/app/sitemap";

describe("sitemap", () => {
  it("lists only the home page: no private, signed-in or login URL", async () => {
    const entries = await sitemap();
    expect(entries.map((e) => e.url)).toEqual(["https://denotes.co.in"]);
    expect(entries[0]).not.toHaveProperty("lastModified");
  });
});
