import { render, screen, within } from "@testing-library/react";
import AuthLoader from "@/app/components/AuthLoader";

describe("AuthLoader", () => {
  it("is a status region with the label and the logo", () => {
    render(<AuthLoader />);
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent("Checking your session…");
    expect(within(status).getByRole("img", { name: "denotes" })).toBeInTheDocument();
  });

  it("gates animation behind motion-safe", () => {
    const { container } = render(<AuthLoader />);
    const spinner = screen.getByTestId("auth-loader-spinner");
    expect(spinner).toHaveAttribute("aria-hidden", "true");
    expect(spinner.getAttribute("class")).toContain("motion-safe:animate-spin");
    const tokens = Array.from(container.querySelectorAll("[class]")).flatMap((el) => (el.getAttribute("class") || "").split(/\s+/));
    expect(tokens).not.toContain("animate-spin");
    expect(tokens).not.toContain("animate-pulse");
    expect(tokens).toContain("motion-safe:animate-pulse");
  });

  it("avoids mono-rewritten utilities", () => {
    const { container } = render(<AuthLoader />);
    expect(container.innerHTML).not.toMatch(/rounded-full|bg-gradient/);
    expect(container.querySelector("nav")).toBeNull();
  });
});
