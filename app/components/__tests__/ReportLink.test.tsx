import { render, screen, fireEvent } from "@testing-library/react";
import ReportLink from "../ReportLink";

it("opens the print view in a new tab without triggering a clickable parent", () => {
  const onRow = jest.fn();
  render(
    <div onClick={onRow}>
      <ReportLink href="/reports/note/n1" />
    </div>,
  );
  const link = screen.getByRole("link", { name: "Download PDF" });
  expect(link).toHaveAttribute("href", "/reports/note/n1");
  expect(link).toHaveAttribute("target", "_blank");
  expect(link).toHaveClass("min-h-11");
  fireEvent.click(link);
  expect(onRow).not.toHaveBeenCalled();
});

it("shows a short label on phones and keeps the full accessible name", () => {
  render(<ReportLink href="/reports/note/n1" shortLabel="PDF" />);
  expect(screen.getByRole("link", { name: "Download PDF" })).toBeInTheDocument();
  expect(screen.getByText("PDF")).toHaveClass("md:hidden");
});
