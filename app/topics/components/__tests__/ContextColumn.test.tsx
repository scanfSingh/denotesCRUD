import { render, screen, fireEvent, within } from "@testing-library/react";
import ContextColumn, { LinkTopicSearch } from "@/app/topics/components/ContextColumn";

const t = (id: string, title: string, extra = {}) => ({ _id: id, title, description: "", linkedTopics: [] as string[], ...extra });
const topics = [
  t("a", "Root A", { linkedTopics: ["b"], createdAt: new Date("2024-01-02"), updatedAt: new Date("2024-02-03") }),
  t("b", "Linked B", { subjectId: "s1" }),
  t("c", "Candidate C"),
  t("d", "Candidate D"),
  t("e", "Sub E", { parentTopicId: "a" }),
];
const subjects = [{ _id: "s1", title: "Math", description: "", color: "#123456" }];

function setup(overrides: Partial<React.ComponentProps<typeof ContextColumn>> = {}) {
  const handlers = {
    onSelectTopic: jest.fn(),
    onLink: jest.fn(),
    onUnlink: jest.fn(),
    onAddSubTopic: jest.fn(),
    onDelete: jest.fn(),
  };
  render(<ContextColumn topic={topics[0]} topics={topics} subjects={subjects} {...handlers} {...overrides} />);
  return handlers;
}

describe("ContextColumn", () => {
  it("lists linked topics, selects one on click and unlinks with an accessible name", () => {
    const h = setup();
    const section = within(screen.getByRole("heading", { name: /Linked topics/ }).closest("section")!);
    fireEvent.click(section.getByRole("button", { name: "Linked B" }));
    expect(h.onSelectTopic).toHaveBeenCalledWith("b");
    fireEvent.click(section.getByRole("button", { name: "Unlink Linked B" }));
    expect(h.onUnlink).toHaveBeenCalledWith("b");
  });

  it("shows an empty message when nothing is linked", () => {
    setup({ topic: topics[2] });
    expect(screen.getByText("No linked topics.")).toBeInTheDocument();
  });

  it("lists sub-topics, selects them, and Add sub-topic fires the handler", () => {
    const h = setup();
    const section = within(screen.getByRole("heading", { name: /Sub-topics/ }).closest("section")!);
    fireEvent.click(section.getByRole("button", { name: "Sub E" }));
    expect(h.onSelectTopic).toHaveBeenCalledWith("e");
    fireEvent.click(section.getByRole("button", { name: "Add sub-topic" }));
    expect(h.onAddSubTopic).toHaveBeenCalled();
  });

  it("shows Created and Updated from real fields, 'Unknown' when missing, and never Shared with", () => {
    const { unmount } = render(<div />);
    unmount();
    setup();
    const details = within(screen.getByRole("heading", { name: "Details" }).closest("section")!);
    expect(details.getByText(new Date("2024-01-02").toLocaleDateString())).toBeInTheDocument();
    expect(details.getByText(new Date("2024-02-03").toLocaleDateString())).toBeInTheDocument();
    expect(screen.queryByText(/Shared with/i)).toBeNull();
  });

  it("falls back to Unknown for missing dates", () => {
    setup({ topic: topics[2] });
    expect(screen.getAllByText("Unknown")).toHaveLength(2);
  });

  it("Delete topic calls onDelete", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: "Delete topic" }));
    expect(h.onDelete).toHaveBeenCalled();
  });
});

describe("LinkTopicSearch", () => {
  const candidates = [t("c", "Candidate C"), t("d", "Candidate D"), t("x", "Other")];

  it("is a labelled combobox that controls a listbox", () => {
    render(<LinkTopicSearch candidates={candidates} onPick={jest.fn()} />);
    const combo = screen.getByRole("combobox", { name: "Link another topic" });
    expect(combo).toHaveAttribute("aria-expanded", "false");
    fireEvent.focus(combo);
    expect(combo).toHaveAttribute("aria-expanded", "true");
    expect(combo.getAttribute("aria-controls")).toBe(screen.getByRole("listbox").id);
    expect(screen.getAllByRole("option")).toHaveLength(3);
  });

  it("filters candidates by the typed text", () => {
    render(<LinkTopicSearch candidates={candidates} onPick={jest.fn()} />);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "cand" } });
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Candidate C", "Candidate D"]);
    fireEvent.change(screen.getByRole("combobox"), { target: { value: "zzz" } });
    expect(screen.queryAllByRole("option")).toHaveLength(0);
  });

  it("picks with the mouse and clears the input", () => {
    const onPick = jest.fn();
    render(<LinkTopicSearch candidates={candidates} onPick={onPick} />);
    const combo = screen.getByRole("combobox");
    fireEvent.change(combo, { target: { value: "Other" } });
    fireEvent.mouseDown(screen.getByRole("option", { name: "Other" }));
    expect(onPick).toHaveBeenCalledWith("x");
    expect(combo).toHaveValue("");
    expect(combo).toHaveAttribute("aria-expanded", "false");
  });

  it("supports ArrowDown/ArrowUp, Enter and Escape from the keyboard", () => {
    const onPick = jest.fn();
    render(<LinkTopicSearch candidates={candidates} onPick={onPick} />);
    const combo = screen.getByRole("combobox");
    fireEvent.focus(combo);
    fireEvent.keyDown(combo, { key: "ArrowDown" });
    expect(combo.getAttribute("aria-activedescendant")).toBe(screen.getAllByRole("option")[1].id);
    fireEvent.keyDown(combo, { key: "ArrowUp" });
    fireEvent.keyDown(combo, { key: "ArrowDown" });
    fireEvent.keyDown(combo, { key: "Enter" });
    expect(onPick).toHaveBeenCalledWith("d");

    fireEvent.focus(combo);
    fireEvent.keyDown(combo, { key: "Escape" });
    expect(combo).toHaveAttribute("aria-expanded", "false");
  });
});
