import { render, screen, fireEvent, within } from "@testing-library/react";
import TopicsHeader from "@/app/topics/components/TopicsHeader";
import TopicsModeToggle from "@/app/topics/TopicsModeToggle";

const stats = { subjects: 2, topics: 5, root: 3, linked: 1 };

function setup(props: Partial<React.ComponentProps<typeof TopicsHeader>> = {}) {
  const onSearch = jest.fn();
  const utils = render(
    <TopicsHeader stats={stats} searchQuery="" onSearchQueryChange={onSearch} {...props} />
  );
  return { onSearch, ...utils };
}

describe("TopicsHeader", () => {
  it("renders a banner with an h1, the four stat chips, and the labelled search", () => {
    setup();
    expect(screen.getByRole("banner")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Topics" })).toBeInTheDocument();
    const chips = within(screen.getByRole("list", { name: "Topic statistics" })).getAllByRole("listitem");
    expect(chips.map((c) => c.textContent)).toEqual(["2 subjects", "5 topics", "3 root", "1 linked"]);
    expect(screen.getByLabelText("Search topics")).toHaveAttribute("type", "search");
  });

  it("singularises one subject and one topic", () => {
    setup({ stats: { subjects: 1, topics: 1, root: 1, linked: 0 } });
    expect(screen.getByText("1 subject")).toBeInTheDocument();
    expect(screen.getByText("1 topic")).toBeInTheDocument();
  });

  it("reports typing and shows a clear button only when there is text", () => {
    const { onSearch, rerender } = setup();
    expect(screen.queryByRole("button", { name: "Clear search" })).toBeNull();
    fireEvent.change(screen.getByLabelText("Search topics"), { target: { value: "abc" } });
    expect(onSearch).toHaveBeenCalledWith("abc");
    rerender(<TopicsHeader stats={stats} searchQuery="abc" onSearchQueryChange={onSearch} />);
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(onSearch).toHaveBeenLastCalledWith("");
    expect(screen.getByLabelText("Search topics")).toHaveFocus();
  });

  it("focuses the search on Cmd+K and Ctrl+K and prevents the default", () => {
    setup();
    const input = screen.getByLabelText("Search topics");
    const meta = new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(meta);
    expect(meta.defaultPrevented).toBe(true);
    expect(input).toHaveFocus();
    input.blur();
    const ctrl = new KeyboardEvent("keydown", { key: "K", ctrlKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(ctrl);
    expect(ctrl.defaultPrevented).toBe(true);
    expect(input).toHaveFocus();
  });

  it("ignores a plain k and Cmd+K from inside a contenteditable (rich text editor)", () => {
    setup();
    const input = screen.getByLabelText("Search topics");
    const plain = new KeyboardEvent("keydown", { key: "k", bubbles: true, cancelable: true });
    document.body.dispatchEvent(plain);
    expect(plain.defaultPrevented).toBe(false);
    expect(input).not.toHaveFocus();

    const editable = document.createElement("div");
    Object.defineProperty(editable, "isContentEditable", { value: true });
    document.body.appendChild(editable);
    const inEditor = new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true, cancelable: true });
    editable.dispatchEvent(inEditor);
    expect(inEditor.defaultPrevented).toBe(false);
    expect(input).not.toHaveFocus();
    editable.remove();
  });

  it("removes the key listener on unmount", () => {
    const { unmount } = setup();
    unmount();
    const ev = new KeyboardEvent("keydown", { key: "k", metaKey: true, bubbles: true, cancelable: true });
    document.body.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(false);
  });

  it("renders the modeToggle and actions slots", () => {
    setup({ modeToggle: <span>TOGGLE</span>, actions: <button type="button">ACTION</button> });
    expect(screen.getByText("TOGGLE")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ACTION" })).toBeInTheDocument();
  });

  it("is a sticky 64px-offset header", () => {
    setup();
    expect(screen.getByRole("banner").className).toContain("sticky top-16");
  });
});

describe("TopicsModeToggle", () => {
  it("is a labelled group of two aria-pressed buttons and calls onChange", () => {
    const onChange = jest.fn();
    render(<TopicsModeToggle mode="edit" onChange={onChange} />);
    const group = within(screen.getByRole("group", { name: "Topics mode" }));
    expect(group.getByRole("button", { name: "Edit" })).toHaveAttribute("aria-pressed", "true");
    const read = group.getByRole("button", { name: "Read-only" });
    expect(read).toHaveAttribute("aria-pressed", "false");
    expect(read).toHaveTextContent("Read");
    fireEvent.click(read);
    expect(onChange).toHaveBeenCalledWith("view");
  });

  it("has no hint paragraph and 44px targets below md", () => {
    render(<TopicsModeToggle mode="view" onChange={jest.fn()} />);
    expect(screen.queryByText(/Browse only/)).toBeNull();
    screen.getAllByRole("button").forEach((b) => expect(b.className).toContain("min-h-11"));
  });
});
