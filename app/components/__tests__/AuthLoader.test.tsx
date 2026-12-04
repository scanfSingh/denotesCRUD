import { render, screen, within } from "@testing-library/react";
import AuthLoader from "@/app/components/AuthLoader";

describe("AuthLoader", () => {
  it("is a polite status region with sr-only label, visible copy and the logo", () => {
    const { container } = render(<AuthLoader />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(status).toHaveAttribute("data-testid", "auth-loader");
    expect(status).toHaveTextContent("Checking your session…");
    expect(status).toHaveTextContent("Getting your notes ready…");
    expect(within(status).getByRole("img", { name: "denotes" })).toBeInTheDocument();
    expect(container.querySelector("span.sr-only")).toHaveTextContent("Checking your session…");
    const visible = screen.getByText("Getting your notes ready…");
    expect(visible.tagName).toBe("P");
    expect(visible).toHaveAttribute("aria-hidden", "true");
  });

  it("custom label replaces only the sr-only text", () => {
    const { container } = render(<AuthLoader label="Loading" />);
    expect(container.querySelector("span.sr-only")).toHaveTextContent("Loading");
    expect(screen.queryByText("Checking your session…")).toBeNull();
    expect(screen.getByText("Getting your notes ready…")).toBeInTheDocument();
  });

  it("renders the 96px animated logo with no spinner", () => {
    const { container } = render(<AuthLoader />);
    expect(screen.queryByTestId("auth-loader-spinner")).toBeNull();
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("width", "96");
    expect(svg).toHaveAttribute("height", "96");
    expect(svg).toHaveAttribute("viewBox", "0 0 64 64");
    expect(container.querySelector(".logo-anim-bowl")).not.toBeNull();
    expect(container.querySelector("g.logo-anim-pen")).not.toBeNull();
    expect(container.querySelector("circle")).toBeNull();
  });

  it("has no always-on animate-* utilities and no <style> element", () => {
    const { container } = render(<AuthLoader />);
    const tokens = Array.from(container.querySelectorAll("[class]")).flatMap((el) => (el.getAttribute("class") || "").split(/\s+/));
    expect(tokens).not.toContain("animate-spin");
    expect(tokens).not.toContain("animate-pulse");
    expect(tokens.some((t) => t.startsWith("animate-") || t.startsWith("motion-safe:animate-"))).toBe(false);
    expect(container.querySelector("style")).toBeNull();
  });

  it("mono: gradient tile hidden, solid black tile shown, no mono-rewritten utilities", () => {
    const { container } = render(<AuthLoader />);
    const [gradient, solid] = Array.from(container.querySelectorAll("rect"));
    expect(gradient.getAttribute("class")).toContain("mono:hidden");
    expect(solid.getAttribute("class")).toContain("hidden");
    expect(solid.getAttribute("class")).toContain("mono:block");
    expect(solid).toHaveAttribute("fill", "#000000");
    expect(container.innerHTML).not.toMatch(/rounded-full|bg-gradient/);
    expect(container.querySelector("nav")).toBeNull();
  });
});
