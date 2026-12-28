import { render, screen } from "@testing-library/react";
import { FeatureFlagsProvider } from "@/app/components/FeatureFlagsProvider";
import { featureFlags, mergeWithDefaults } from "@/lib/featureFlags";
import GuestHome from "../GuestHome";

const show = (enabled: boolean) =>
  render(
    <FeatureFlagsProvider flags={mergeWithDefaults({ interview: { ...featureFlags.interview, enabled } })}>
      <GuestHome />
    </FeatureFlagsProvider>
  );

const links = (container: HTMLElement) => container.querySelectorAll('a[href="/mock-interview"]');

describe("GuestHome mock interview links", () => {
  it("links from the header, a section and the footer when interviews are on", () => {
    const { container } = show(true);
    expect(links(container)).toHaveLength(3);
    expect(container.querySelector('header a[href="/mock-interview"]')).toHaveTextContent("Mock interviews");
    expect(screen.getByRole("heading", { name: "AI mock interview practice" })).toBeInTheDocument();
    expect(container.querySelector('footer a[href="/mock-interview"]')).toHaveTextContent("Mock interview practice");
  });

  it("has none when interviews are off", () => {
    const { container } = show(false);
    expect(links(container)).toHaveLength(0);
    expect(screen.queryByRole("heading", { name: "AI mock interview practice" })).toBeNull();
  });
});
