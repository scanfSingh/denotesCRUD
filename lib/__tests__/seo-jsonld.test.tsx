import { render } from "@testing-library/react";
import JsonLd from "@/app/components/JsonLd";
import { featureFlags, mergeWithDefaults } from "@/lib/featureFlags";
import { siteGraph } from "@/lib/seo/jsonld";

const flags = (enabled: boolean) => mergeWithDefaults({ interview: { ...featureFlags.interview, enabled } });

describe("siteGraph", () => {
  it("describes the site, organisation and application without ratings or reviews", () => {
    const data = siteGraph(flags(true));
    expect(data["@graph"].map((n) => n["@type"])).toEqual(["WebSite", "Organization", "SoftwareApplication"]);
    expect(JSON.stringify(data)).not.toMatch(/aggregateRating|ratingValue|ratingCount|"review/i);
  });

  it("mentions mock interviews only when the flag is on", () => {
    expect(JSON.stringify(siteGraph(flags(true)))).toMatch(/mock interview/i);
    expect(JSON.stringify(siteGraph(flags(false)))).not.toMatch(/interview/i);
  });
});

describe("JsonLd", () => {
  it("writes parseable JSON with '<' escaped", () => {
    const { container } = render(<JsonLd data={{ a: "</script><b>" }} />);
    const raw = container.querySelector('script[type="application/ld+json"]')!.innerHTML;
    expect(raw).not.toContain("<");
    expect(JSON.parse(raw)).toEqual({ a: "</script><b>" });
  });
});
