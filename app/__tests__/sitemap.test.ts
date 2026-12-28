import sitemap from "@/app/sitemap";

let mockInterview = true;
jest.mock("@/app/feature-flags-actions", () => ({
  getAllFeatureFlags: jest.fn(async () => ({ interview: { enabled: mockInterview } })),
}));

const urls = async () => (await sitemap()).map((e) => e.url);

describe("sitemap", () => {
  it("lists only the public pages: no private, signed-in or login URL", async () => {
    mockInterview = true;
    expect(await urls()).toEqual(["https://denotes.co.in", "https://denotes.co.in/mock-interview"]);
    for (const entry of await sitemap()) expect(entry).not.toHaveProperty("lastModified");
  });

  it("omits /mock-interview when interviews are off", async () => {
    mockInterview = false;
    expect(await urls()).toEqual(["https://denotes.co.in"]);
  });
});
