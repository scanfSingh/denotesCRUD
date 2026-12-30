import { render, screen } from "@testing-library/react";
import LinkedInLink from "../LinkedInLink";

it("opens the denotes LinkedIn Page in a new tab and says so", () => {
  render(<LinkedInLink className="min-h-11" />);
  const link = screen.getByRole("link", { name: "Follow on LinkedIn (opens in a new tab)" });
  expect(link).toHaveAttribute("href", "https://www.linkedin.com/company/144311869/");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveAttribute("rel", "noopener noreferrer");
  expect(link).toHaveClass("min-h-11");
});
