import { render, screen, fireEvent } from "@testing-library/react";
import LinkTopicSearch from "@/app/topics/components/LinkTopicSearch";

const t = (id: string, title: string) => ({ _id: id, title, description: "", linkedTopics: [] as string[] });
const candidates = [t("c", "Candidate C"), t("d", "Candidate D"), t("x", "Other")];

describe("LinkTopicSearch", () => {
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

  it("autoFocus focuses the input and Escape calls onClose", () => {
    const onClose = jest.fn();
    render(<LinkTopicSearch candidates={candidates} onPick={jest.fn()} autoFocus onClose={onClose} />);
    const combo = screen.getByRole("combobox");
    expect(combo).toHaveFocus();
    fireEvent.keyDown(combo, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("Enter never submits a surrounding form, even with no results", () => {
    const onSubmit = jest.fn((e: React.FormEvent) => e.preventDefault());
    render(
      <form onSubmit={onSubmit}>
        <LinkTopicSearch candidates={candidates} onPick={jest.fn()} />
      </form>
    );
    const combo = screen.getByRole("combobox");
    fireEvent.change(combo, { target: { value: "zzz" } });
    const ev = new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true });
    combo.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
