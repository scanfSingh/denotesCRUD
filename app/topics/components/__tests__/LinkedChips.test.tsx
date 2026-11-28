import { render, screen, fireEvent } from "@testing-library/react";
import LinkedChips from "@/app/topics/components/LinkedChips";

const t = (id: string, title: string, extra = {}) => ({ _id: id, title, description: "", linkedTopics: [] as string[], ...extra });
const topics = [t("a", "Root A", { linkedTopics: ["b"] }), t("b", "Linked B"), t("c", "Candidate C"), t("d", "Candidate D")];

function setup(topic = topics[0]) {
  const h = { onSelectTopic: jest.fn(), onLink: jest.fn(), onUnlink: jest.fn() };
  render(<LinkedChips topic={topic} topics={topics} {...h} />);
  return h;
}

describe("LinkedChips", () => {
  it("opens a linked topic and unlinks it with an accessible name", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: "Linked B" }));
    expect(h.onSelectTopic).toHaveBeenCalledWith("b");
    fireEvent.click(screen.getByRole("button", { name: "Unlink Linked B" }));
    expect(h.onUnlink).toHaveBeenCalledWith("b");
  });

  it("renders only + Link when nothing is linked", () => {
    setup(topics[2]);
    expect(screen.queryByRole("button", { name: /^Unlink/ })).toBeNull();
    expect(screen.getByRole("button", { name: "+ Link" })).toBeInTheDocument();
  });

  it("+ Link toggles aria-expanded and focuses the search, excluding self and linked topics", () => {
    setup();
    const trigger = screen.getByRole("button", { name: "+ Link" });
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(trigger);
    expect(trigger).toHaveAttribute("aria-expanded", "true");
    const combo = screen.getByRole("combobox", { name: "Link another topic" });
    expect(combo).toHaveFocus();
    expect(trigger.getAttribute("aria-controls")).toBe((combo.parentElement!.parentElement as HTMLElement).id);
    expect(screen.getAllByRole("option").map((o) => o.textContent)).toEqual(["Candidate C", "Candidate D"]);
  });

  it("picking links the topic, closes the search and returns focus to + Link", () => {
    const h = setup();
    const trigger = screen.getByRole("button", { name: "+ Link" });
    fireEvent.click(trigger);
    fireEvent.mouseDown(screen.getByRole("option", { name: "Candidate C" }));
    expect(h.onLink).toHaveBeenCalledWith("c");
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(trigger).toHaveFocus();
  });

  it("Escape closes the search and focuses + Link", () => {
    setup();
    const trigger = screen.getByRole("button", { name: "+ Link" });
    fireEvent.click(trigger);
    fireEvent.keyDown(screen.getByRole("combobox"), { key: "Escape" });
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it("every button has a 44px touch target class", () => {
    setup();
    screen.getAllByRole("button").forEach((b) => expect(b.className).toContain("min-h-11"));
  });
});
