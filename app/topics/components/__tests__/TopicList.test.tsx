import { render, screen, fireEvent } from "@testing-library/react";
import TopicList from "@/app/topics/components/TopicList";

const t = (id: string, title: string, extra = {}) => ({ _id: id, title, description: "<p>secret excerpt</p>", linkedTopics: [] as string[], ...extra });
const topics = [
  t("a", "Root A", { subjectId: "s1", linkedTopics: ["c"] }),
  t("b", "Child B", { parentTopicId: "a" }),
  t("c", "Other C"),
];
const subjects = [{ _id: "s1", title: "Math", description: "", color: "#123456" }];

function setup(props: Partial<React.ComponentProps<typeof TopicList>> = {}) {
  const onSelect = jest.fn();
  render(
    <TopicList topics={topics} allTopics={topics} subjects={subjects} selectedId={null} highlightedId={null} onSelect={onSelect} {...props} />
  );
  return onSelect;
}

describe("TopicList", () => {
  it("renders one button per topic with title and meta, no card headings or excerpts", () => {
    setup();
    expect(screen.getAllByRole("button")).toHaveLength(3);
    expect(screen.getByRole("button", { name: /^Root A/ })).toHaveTextContent("Math · 1 link · 1 sub-topic");
    expect(screen.getByRole("button", { name: /Child B/ })).toHaveTextContent("Root A");
    expect(screen.queryByRole("heading")).toBeNull();
    expect(screen.queryByText(/secret excerpt/)).toBeNull();
  });

  it("marks only the selected item with aria-current and exposes data-topic-id", () => {
    setup({ selectedId: "b" });
    const items = screen.getAllByRole("button");
    expect(items.map((b) => b.getAttribute("aria-current"))).toEqual([null, "true", null]);
    expect(items[0]).toHaveAttribute("data-topic-id", "a");
    expect(items[1].className).toContain("border-l-[3px]");
    expect(items[1].className).toContain("dark:border-indigo-400");
  });

  it("applies the highlight ring and calls onSelect on click", () => {
    const onSelect = setup({ highlightedId: "c" });
    expect(screen.getByRole("button", { name: /Other C/ }).className).toContain("ring-2");
    fireEvent.click(screen.getByRole("button", { name: /Other C/ }));
    expect(onSelect).toHaveBeenCalledWith("c");
  });

  it("items have a 44px touch target class", () => {
    setup();
    screen.getAllByRole("button").forEach((b) => expect(b.className).toContain("min-h-11"));
  });
});
