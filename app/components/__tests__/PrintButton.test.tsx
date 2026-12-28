import { render, screen, fireEvent } from "@testing-library/react";
import PrintButton from "@/app/components/PrintButton";

it("opens the print dialog and hides itself in print", () => {
  window.print = jest.fn();
  render(<PrintButton />);
  const button = screen.getByRole("button", { name: "Print / Save as PDF" });
  expect(button).toHaveClass("print:hidden");
  fireEvent.click(button);
  expect(window.print).toHaveBeenCalled();
});
