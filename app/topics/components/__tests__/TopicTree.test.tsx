import { useState } from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import TopicTree from "@/app/topics/components/TopicTree";
import { buildTree } from "@/lib/topics/tree";

const t = (id: string, title: string, extra = {}) => ({ _id: id, title, description: "", linkedTopics: [] as string[], ...extra });
const topics = [
  t("r1", "Root A", { linkedTopics: ["x"] }),
  t("c1", "Child One", { parentTopicId: "r1" }),
  t("c2", "Child Two", { parentTopicId: "r1" }),
  t("r2", "Root B"),
];
const nodes = buildTree(topics);

function Harness({ selectable = false, onSelect = jest.fn(), onCheck = jest.fn(), initial = ["r1"] }: {
  selectable?: boolean;
  onSelect?: (id: string) => void;
  onCheck?: (id: string) => void;
  initial?: string[];
}) {
  const [expanded, setExpanded] = useState(new Set(initial));
  const [selected, setSelected] = useState<string | null>(null);
  return (
    <TopicTree
      nodes={nodes}
      expanded={expanded}
      onToggle={(id) => {
        const n = new Set(expanded);
        if (n.has(id)) n.delete(id);
        else n.add(id);
        setExpanded(n);
      }}
      selectedId={selected}
      onSelect={(id) => {
        setSelected(id);
        onSelect(id);
      }}
      selectable={selectable}
      checkedIds={new Set(["r2"])}
      onCheck={onCheck}
    />
  );
}

const item = (name: string) => screen.getAllByRole("treeitem").find((el) => within(el).queryByText(name) && el.querySelector(":scope > div")?.textContent?.includes(name))!;

describe("TopicTree", () => {
  it("has tree semantics with groups, levels and aria-expanded only on parents", () => {
    render(<Harness />);
    expect(screen.getByRole("tree", { name: "Topics" })).toBeInTheDocument();
    expect(screen.getAllByRole("treeitem")).toHaveLength(4);
    expect(screen.getAllByRole("group")).toHaveLength(1);
    expect(item("Root A")).toHaveAttribute("aria-expanded", "true");
    expect(item("Root B")).not.toHaveAttribute("aria-expanded");
    expect(item("Child One")).toHaveAttribute("aria-level", "2");
  });

  it("toggles aria-expanded with the chevron button and hides children", () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("button", { name: "Collapse Root A" }));
    expect(screen.getAllByRole("treeitem")).toHaveLength(2);
    expect(item("Root A")).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(screen.getByRole("button", { name: "Expand Root A" }));
    expect(screen.getAllByRole("treeitem")).toHaveLength(4);
  });

  it("selects on click and marks aria-selected", () => {
    const onSelect = jest.fn();
    render(<Harness onSelect={onSelect} />);
    fireEvent.click(screen.getByText("Child One"));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onSelect).toHaveBeenCalledWith("c1");
    expect(item("Child One")).toHaveAttribute("aria-selected", "true");
    expect(item("Root A")).toHaveAttribute("aria-selected", "false");
  });

  it("has a single tab stop (roving tabindex)", () => {
    render(<Harness />);
    const stops = screen.getAllByRole("treeitem").filter((el) => el.tabIndex === 0);
    expect(stops).toHaveLength(1);
    expect(stops[0]).toBe(item("Root A"));
  });

  it("moves focus with ArrowDown/ArrowUp/Home/End and updates the tab stop", () => {
    render(<Harness />);
    item("Root A").focus();
    fireEvent.keyDown(item("Root A"), { key: "ArrowDown" });
    expect(item("Child One")).toHaveFocus();
    expect(item("Child One").tabIndex).toBe(0);
    expect(item("Root A").tabIndex).toBe(-1);
    fireEvent.keyDown(item("Child One"), { key: "ArrowUp" });
    expect(item("Root A")).toHaveFocus();
    fireEvent.keyDown(item("Root A"), { key: "End" });
    expect(item("Root B")).toHaveFocus();
    fireEvent.keyDown(item("Root B"), { key: "Home" });
    expect(item("Root A")).toHaveFocus();
  });

  it("ArrowLeft collapses then moves to the parent; ArrowRight expands then moves in", () => {
    render(<Harness />);
    item("Root A").focus();
    fireEvent.keyDown(item("Root A"), { key: "ArrowLeft" }); // collapse
    expect(item("Root A")).toHaveAttribute("aria-expanded", "false");
    fireEvent.keyDown(item("Root A"), { key: "ArrowRight" }); // expand
    expect(item("Root A")).toHaveAttribute("aria-expanded", "true");
    fireEvent.keyDown(item("Root A"), { key: "ArrowRight" }); // into first child
    expect(item("Child One")).toHaveFocus();
    fireEvent.keyDown(item("Child One"), { key: "ArrowLeft" }); // out to parent
    expect(item("Root A")).toHaveFocus();
  });

  it("Enter and Space select the focused item", () => {
    const onSelect = jest.fn();
    render(<Harness onSelect={onSelect} />);
    item("Child Two").focus();
    fireEvent.keyDown(item("Child Two"), { key: "Enter" });
    fireEvent.keyDown(item("Child Two"), { key: " " });
    expect(onSelect).toHaveBeenNthCalledWith(1, "c2");
    expect(onSelect).toHaveBeenNthCalledWith(2, "c2");
  });

  it("renders labelled checkboxes only when selectable, without selecting the row", () => {
    const onSelect = jest.fn();
    const onCheck = jest.fn();
    const { unmount } = render(<Harness onSelect={onSelect} onCheck={onCheck} />);
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    unmount();

    render(<Harness selectable onSelect={onSelect} onCheck={onCheck} />);
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    expect(screen.getByRole("checkbox", { name: "Select Root B" })).toBeChecked();
    fireEvent.click(screen.getByRole("checkbox", { name: "Select Root A" }));
    expect(onCheck).toHaveBeenCalledWith("r1");
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("keys pressed inside the checkbox do not trigger tree navigation", () => {
    const onSelect = jest.fn();
    render(<Harness selectable onSelect={onSelect} />);
    fireEvent.keyDown(screen.getByRole("checkbox", { name: "Select Root A" }), { key: "Enter" });
    expect(onSelect).not.toHaveBeenCalled();
  });

  it("shows the sub-topic count and a link indicator", () => {
    render(<Harness />);
    const root = item("Root A");
    expect(within(root).getByText("1 linked")).toBeInTheDocument();
    expect(within(root.querySelector(":scope > div") as HTMLElement).getByText("2")).toBeInTheDocument();
  });

  it("applies the highlight ring to the highlighted topic", () => {
    render(
      <TopicTree nodes={nodes} expanded={new Set()} onToggle={jest.fn()} selectedId={null} onSelect={jest.fn()} highlightedId="r2" />
    );
    expect(item("Root B").querySelector(":scope > div")!.className).toContain("ring-2");
    expect(item("Root A").querySelector(":scope > div")!.className).not.toContain("ring-2");
  });

  it("carries data-topic-id for scroll targeting", () => {
    render(<Harness />);
    expect(item("Root B")).toHaveAttribute("data-topic-id", "r2");
  });
});
