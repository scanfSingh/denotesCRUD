import { render, screen } from "@testing-library/react";
import StatLine from "@/app/topics/components/StatLine";

describe("StatLine", () => {
  it("renders plural forms on one line", () => {
    render(<StatLine stats={{ subjects: 4, topics: 38, root: 9, linked: 12 }} />);
    expect(screen.getByText("4 subjects · 38 topics · 9 root · 12 linked")).toBeInTheDocument();
  });

  it("singularises one subject and one topic", () => {
    render(<StatLine stats={{ subjects: 1, topics: 1, root: 1, linked: 0 }} />);
    expect(screen.getByText("1 subject · 1 topic · 1 root · 0 linked")).toBeInTheDocument();
  });
});
