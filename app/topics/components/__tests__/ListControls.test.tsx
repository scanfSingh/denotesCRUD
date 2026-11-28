import { render, screen, fireEvent, within } from "@testing-library/react";
import ListControls from "@/app/topics/components/ListControls";

function setup(props: Partial<React.ComponentProps<typeof ListControls>> = {}) {
  const h = { onSortChange: jest.fn(), onLayoutChange: jest.fn(), onExpandAll: jest.fn(), onCollapseAll: jest.fn() };
  render(<ListControls shown={1} total={3} sort="title" layout="list" {...h} {...props} />);
  return h;
}

describe("ListControls", () => {
  it("renders Sort by with three options, the count line and the Layout group", () => {
    setup();
    const sort = screen.getByLabelText("Sort by");
    expect(sort).toHaveValue("title");
    expect(within(sort).getAllByRole("option").map((o) => o.textContent)).toEqual(["Title A-Z", "Recently updated", "Recently created"]);
    expect(screen.getByText("Showing 1 of 3 topics")).toBeInTheDocument();
    const group = within(screen.getByRole("group", { name: "Layout" }));
    expect(group.getByRole("button", { name: "List view" })).toHaveAttribute("aria-pressed", "true");
    expect(group.getByRole("button", { name: "Tree view" })).toHaveAttribute("aria-pressed", "false");
  });

  it("reports sort and layout changes", () => {
    const h = setup();
    fireEvent.change(screen.getByLabelText("Sort by"), { target: { value: "updated" } });
    expect(h.onSortChange).toHaveBeenCalledWith("updated");
    fireEvent.click(screen.getByRole("button", { name: "Tree view" }));
    expect(h.onLayoutChange).toHaveBeenCalledWith("tree");
  });

  it("shows Expand all / Collapse all only in tree view and disables sort there", () => {
    const { unmount } = render(<div />);
    unmount();
    const list = setup();
    expect(screen.queryByRole("button", { name: "Expand all" })).toBeNull();
    expect(screen.getByLabelText("Sort by")).toBeEnabled();
    document.body.innerHTML = "";
    const h = { ...list };
    render(<ListControls shown={1} total={3} sort="title" layout="tree" {...h} />);
    expect(screen.getByLabelText("Sort by")).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Expand all" }));
    fireEvent.click(screen.getByRole("button", { name: "Collapse all" }));
    expect(h.onExpandAll).toHaveBeenCalled();
    expect(h.onCollapseAll).toHaveBeenCalled();
  });

  it("has 44px targets below md", () => {
    setup();
    screen.getAllByRole("button").forEach((b) => expect(b.className).toContain("min-h-11"));
  });
});
