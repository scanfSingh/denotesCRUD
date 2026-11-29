import { render, screen } from "@testing-library/react";
import MaskedEmail from "../MaskedEmail";

it("renders the masked text and an sr-only note", () => {
  const { container } = render(<MaskedEmail masked="j***@gmail.com" className="x" />);
  expect(screen.getByText(/j\*\*\*@gmail\.com/)).toBeInTheDocument();
  expect(container.querySelector(".sr-only")?.textContent).toContain("email hidden for privacy");
  expect(container.firstElementChild).toHaveClass("x");
});
