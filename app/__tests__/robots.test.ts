import robots from "@/app/robots";

describe("robots", () => {
  it("disallows only the API, password and confirmation pages and names the sitemap", () => {
    expect(robots()).toEqual({
      rules: [{ userAgent: "*", allow: "/", disallow: ["/api/", "/forgot-password", "/reset-password", "/verify-email"] }],
      sitemap: "https://denotes.co.in/sitemap.xml",
    });
  });
});
