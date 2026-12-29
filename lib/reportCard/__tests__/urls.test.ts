import { linkedInAddToProfileUrl, linkedInShareUrl, ogImageUrl, profileUrl } from "../urls";

describe("urls", () => {
  it("builds profile and image urls", () => {
    expect(profileUrl("ada-abc", "https://x.test")).toBe("https://x.test/u/ada-abc");
    expect(ogImageUrl("ada-abc", undefined, "https://x.test")).toBe("https://x.test/u/ada-abc/opengraph-image");
  });
  it("adds the version to the image url when it is a valid date", () => {
    const at = new Date("2026-02-01T00:00:00.000Z");
    expect(ogImageUrl("ada-abc", at)).toBe(`https://denotes.co.in/u/ada-abc/opengraph-image?v=${at.getTime().toString(36)}`);
    expect(ogImageUrl("ada-abc", at, "https://x.test")).toBe(`https://x.test/u/ada-abc/opengraph-image?v=${at.getTime().toString(36)}`);
    expect(ogImageUrl("ada-abc", new Date(at.getTime() + 1))).not.toBe(ogImageUrl("ada-abc", at));
    expect(ogImageUrl("ada-abc")).toBe("https://denotes.co.in/u/ada-abc/opengraph-image");
    expect(ogImageUrl("ada-abc", new Date("nope"))).toBe("https://denotes.co.in/u/ada-abc/opengraph-image");
  });
  it("builds the share url", () => {
    expect(linkedInShareUrl("https://x.test/u/a")).toBe(
      "https://www.linkedin.com/sharing/share-offsite/?url=https%3A%2F%2Fx.test%2Fu%2Fa"
    );
  });
  it("builds the add-to-profile url", () => {
    const url = linkedInAddToProfileUrl({ role: "Front end & UI", slug: "ada-abc", verifiedAt: "2026-03-05T00:00:00Z", base: "https://x.test" });
    expect(url).toContain("https://www.linkedin.com/profile/add?startTask=CERTIFICATION_NAME");
    expect(url).toContain("name=Job%20Ready%20%E2%80%93%20Front%20end%20%26%20UI");
    expect(url).toContain("issueYear=2026&issueMonth=3");
    expect(url).toContain("certId=ada-abc");
    expect(url).toContain("certUrl=https%3A%2F%2Fx.test%2Fu%2Fada-abc");
  });
});
