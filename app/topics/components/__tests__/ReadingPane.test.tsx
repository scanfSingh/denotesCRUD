import { render, screen, fireEvent, within } from "@testing-library/react";
import ReadingPane from "@/app/topics/components/ReadingPane";

const t = (id: string, title: string, extra = {}) => ({ _id: id, title, description: "", linkedTopics: [] as string[], ...extra });
const topics = [
  t("a", "Root A"),
  t("b", "Child B", { parentTopicId: "a", description: "<p>Full <em>html</em></p>", linkedTopics: ["a", "c"], createdAt: new Date("2024-01-02") }),
  t("c", "Linked C"),
];
const subject = { _id: "s1", title: "Math", description: "", color: "#123456" };

function setup(topic: (typeof topics)[number] | null = topics[1]) {
  const h = { onClose: jest.fn(), onRequestEdit: jest.fn(), onSelectTopic: jest.fn() };
  const utils = render(<ReadingPane topic={topic} topics={topics} subject={subject} {...h} />);
  return { ...h, ...utils };
}

describe("ReadingPane", () => {
  it("is a labelled region with breadcrumb, h2 title, subject, HTML description and date", () => {
    setup();
    const region = within(screen.getByRole("region", { name: "Selected topic" }));
    expect(region.getByRole("heading", { level: 2, name: "Child B" })).toBeInTheDocument();
    expect(region.getByText("html").tagName).toBe("EM");
    expect(region.getByText("Math")).toBeInTheDocument();
    expect(region.getByText(new Date("2024-01-02").toLocaleDateString())).toBeInTheDocument();
    expect(within(region.getByRole("navigation", { name: "Parent topics" })).getByRole("button", { name: "Root A" })).toBeInTheDocument();
  });

  it("shows 'No description' for an empty description", () => {
    setup(topics[0]);
    expect(screen.getByText("No description")).toBeInTheDocument();
  });

  it("Linked Topics chips select and scroll to the target; Edit and Close fire handlers", () => {
    const h = setup();
    expect(screen.getByRole("heading", { name: "Linked Topics", level: 3 })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Linked C" }));
    expect(h.onSelectTopic).toHaveBeenCalledWith("c");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(h.onRequestEdit).toHaveBeenCalledWith("b");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(h.onClose).toHaveBeenCalledTimes(1);
  });

  it("omits the Linked Topics section when there are no links", () => {
    setup(topics[0]);
    expect(screen.queryByText("Linked Topics")).toBeNull();
  });

  it("Escape closes the pane and the listener is removed when the topic clears", () => {
    const { onClose, rerender } = setup();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    rerender(<ReadingPane topic={null} topics={topics} onClose={onClose} onRequestEdit={jest.fn()} onSelectTopic={jest.fn()} />);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("region", { name: "Selected topic" })).toBeNull();
  });

  it("moves focus to the heading when a different topic is opened (not on first render)", () => {
    const { rerender, onClose } = setup(topics[0]);
    expect(screen.getByRole("heading", { level: 2, name: "Root A" })).not.toHaveFocus();
    rerender(<ReadingPane topic={topics[1]} topics={topics} onClose={onClose} onRequestEdit={jest.fn()} onSelectTopic={jest.fn()} />);
    expect(screen.getByRole("heading", { level: 2, name: "Child B" })).toHaveFocus();
  });

  it("uses bottom-sheet classes below xl and static at xl; renders only a hint when empty", () => {
    const { unmount } = setup();
    const cls = screen.getByRole("region", { name: "Selected topic" }).className;
    expect(cls).toContain("fixed inset-x-0 bottom-0");
    expect(cls).toContain("max-h-[75dvh]");
    expect(cls).toContain("xl:static");
    unmount();
    setup(null);
    expect(screen.getByText("Select a topic to read it here.")).toBeInTheDocument();
  });
});
