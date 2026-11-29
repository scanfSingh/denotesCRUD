import { render, screen, fireEvent, within } from "@testing-library/react";
import InfoDrawer from "@/app/topics/components/InfoDrawer";

const t = (id: string, title: string, extra = {}) => ({ _id: id, title, description: "", linkedTopics: [] as string[], ...extra });
const topics = [
  t("a", "Root A", { createdAt: new Date("2024-01-02"), updatedAt: new Date("2024-02-03") }),
  t("e", "Sub E", { parentTopicId: "a" }),
  t("c", "Candidate C"),
];

function setup(overrides: Partial<React.ComponentProps<typeof InfoDrawer>> = {}) {
  const h = { onClose: jest.fn(), onSelectTopic: jest.fn(), onAddSubTopic: jest.fn(), onDelete: jest.fn() };
  const utils = render(<InfoDrawer id="d1" open topic={topics[0]} topics={topics} subjects={[]} {...h} {...overrides} />);
  return { ...h, ...utils };
}

describe("InfoDrawer shared-with indicator", () => {
  it("shows who the topic is shared with", () => {
    setup({ sharedWith: ["Bob", "Cy"] });
    expect(screen.getByText("Shared with Bob, Cy")).toBeInTheDocument();
  });

  it("shows nothing when not shared", () => {
    setup();
    expect(screen.queryByText(/^Shared with/)).toBeNull();
    setup({ sharedWith: [] });
    expect(screen.queryByText(/^Shared with/)).toBeNull();
  });
});

describe("InfoDrawer", () => {
  it("is a complementary named Topic info and focuses its heading when opened", () => {
    setup();
    const drawer = screen.getByRole("complementary", { name: "Topic info" });
    expect(drawer).toHaveAttribute("id", "d1");
    const heading = within(drawer).getByRole("heading", { name: "Topic info" });
    expect(heading).toHaveAttribute("tabindex", "-1");
    expect(heading).toHaveFocus();
  });

  it("is hidden but present while closed so aria-controls resolves", () => {
    setup({ open: false });
    expect(screen.queryByRole("complementary", { name: "Topic info" })).toBeNull();
    expect(document.getElementById("d1")).toHaveAttribute("hidden");
  });

  it("lists sub-topics, selects them and Add sub-topic fires the handler", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: "Sub E" }));
    expect(h.onSelectTopic).toHaveBeenCalledWith("e");
    fireEvent.click(screen.getByRole("button", { name: "Add sub-topic" }));
    expect(h.onAddSubTopic).toHaveBeenCalled();
  });

  it("shows Created and Updated, Unknown when missing, never Shared with", () => {
    const { unmount } = setup();
    expect(screen.getByText(new Date("2024-01-02").toLocaleDateString())).toBeInTheDocument();
    expect(screen.getByText(new Date("2024-02-03").toLocaleDateString())).toBeInTheDocument();
    expect(screen.queryByText(/Shared with/i)).toBeNull();
    unmount();
    setup({ topic: topics[2] });
    expect(screen.getAllByText("Unknown")).toHaveLength(2);
  });

  it("Delete topic calls onDelete and every button is type=button with a 44px class", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: "Delete topic" }));
    expect(h.onDelete).toHaveBeenCalled();
    screen.getAllByRole("button").forEach((b) => {
      expect(b).toHaveAttribute("type", "button");
      expect(b.className).toContain("min-h-11");
    });
  });

  it("Close and Escape call onClose; Escape is ignored while closed", () => {
    const h = setup();
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(h.onClose).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(h.onClose).toHaveBeenCalledTimes(2);
    h.unmount();
    const closed = setup({ open: false });
    fireEvent.keyDown(document, { key: "Escape" });
    expect(closed.onClose).not.toHaveBeenCalled();
  });
});
