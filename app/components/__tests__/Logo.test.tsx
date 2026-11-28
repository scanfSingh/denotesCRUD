import { render, screen } from "@testing-library/react";
import Logo from "@/app/components/Logo";

const BOWL = "M35 45.5A10.5 10.5 0 1 1 35 32.5";

const bowl = (c: HTMLElement) => c.querySelector(`path[d="${BOWL}"]`);

describe("Logo", () => {
  it("renders inline SVG geometry with no <text>", () => {
    const { container } = render(<Logo size={48} />);
    expect(container.querySelector("text")).toBeNull();
    expect(container.querySelector("path")).not.toBeNull();
    expect(container.querySelector("rect")).not.toBeNull();
  });

  it("detailed (size 48): stroke 6, cap, nib, no dot", () => {
    const { container } = render(<Logo size={48} />);
    expect(bowl(container)).toHaveAttribute("stroke-width", "6");
    expect(container.querySelector('rect[fill="#C4B5FD"]')).not.toBeNull();
    expect(container.querySelector('path[d="M35 38h9l-4.5 10z"]')).not.toBeNull();
    expect(container.querySelector("circle")).toBeNull();
  });

  it.each([64, 140])("shows the tip dot at size %i", (size) => {
    const { container } = render(<Logo size={size} />);
    expect(container.querySelector("circle")).toHaveAttribute("r", "1.6");
  });

  it("compact (size 32): stroke 7, wide stem, no cap or dot", () => {
    const { container } = render(<Logo size={32} />);
    expect(bowl(container)).toHaveAttribute("stroke-width", "7");
    expect(container.querySelector('path[d="M35 38h10l-5 10z"]')).not.toBeNull();
    expect(container.querySelector('rect[width="10"]')).not.toBeNull();
    expect(container.querySelector('rect[fill="#C4B5FD"]')).toBeNull();
    expect(container.querySelector("circle")).toBeNull();
  });

  it("micro (size 20): stroke 8, single-shape pen", () => {
    const { container } = render(<Logo size={20} />);
    expect(bowl(container)).toHaveAttribute("stroke-width", "8");
    expect(container.querySelector('path[d="M35 9h10v29l-5 10-5-10z"]')).not.toBeNull();
    expect(container.querySelector('rect[fill="#FFFFFF"]')).toBeNull();
  });

  it("variant overrides size", () => {
    const { container } = render(<Logo size={100} variant="micro" />);
    expect(bowl(container)).toHaveAttribute("stroke-width", "8");
    expect(container.querySelector("circle")).toBeNull();
  });

  it("without wordmark: role=img named denotes", () => {
    render(<Logo size={32} />);
    expect(screen.getByRole("img", { name: "denotes" })).toBeInTheDocument();
  });

  it("with wordmark: svg is aria-hidden and text is the only name", () => {
    const { container } = render(<Logo size={32} showWordmark />);
    expect(screen.queryByRole("img")).toBeNull();
    expect(container.querySelector("svg")).toHaveAttribute("aria-hidden", "true");
    expect(screen.getAllByText("denotes")).toHaveLength(1);
  });

  it("mono: solid black tile, gradient hidden, glyph fill classes", () => {
    const { container } = render(<Logo size={64} />);
    const rects = container.querySelectorAll("rect");
    const gradientTile = rects[0];
    const solidTile = rects[1];
    expect(gradientTile.getAttribute("class")).toContain("mono:hidden");
    expect(solidTile.getAttribute("class")).toContain("hidden");
    expect(solidTile.getAttribute("class")).toContain("mono:block");
    expect(solidTile).toHaveAttribute("fill", "#000000");
    expect(container.querySelector('rect[fill="#C4B5FD"]')?.getAttribute("class")).toContain("mono:fill-white");
    expect(container.querySelector("circle")?.getAttribute("class")).toContain("mono:fill-black");
  });

  it("gradient colours, 22% radius and unique gradient ids", () => {
    const { container } = render(
      <>
        <Logo size={32} />
        <Logo size={32} />
      </>
    );
    const stops = container.querySelectorAll("linearGradient")[0].querySelectorAll("stop");
    expect(stops[0]).toHaveAttribute("stop-color", "#4F46E5");
    expect(stops[1]).toHaveAttribute("stop-color", "#7C3AED");
    expect(Number(container.querySelector("rect")?.getAttribute("rx"))).toBeCloseTo(14.08);
    const ids = Array.from(container.querySelectorAll("linearGradient")).map((g) => g.id);
    expect(ids[0]).not.toBe(ids[1]);
  });
});
