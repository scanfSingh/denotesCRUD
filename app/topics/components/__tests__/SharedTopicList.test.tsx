import { render, screen, fireEvent, within } from "@testing-library/react";
import SharedTopicList from "@/app/topics/components/SharedTopicList";
import type { SharedTopicItem } from "@/lib/topics/shared";

const item = (id: string, title: string, by: string, name: string, at?: string): SharedTopicItem => ({
  _id: id,
  title,
  description: "",
  linkedTopics: [],
  sharedBy: by,
  sharedByName: name,
  sharedAt: at ? new Date(at) : undefined,
});
const items = [
  item("a", "Alpha", "u1", "Ann Lee", "2024-03-05T12:00:00Z"),
  item("b", "Beta", "u1", "Ann Lee", "2024-03-06T12:00:00Z"),
  item("c", "Gamma", "u2", "Bob"),
];

describe("SharedTopicList", () => {
  it("renders a heading per sharer and rows with sharer name and date", () => {
    render(<SharedTopicList items={items} selectedId={null} onSelect={jest.fn()} />);
    expect(screen.getByTestId("shared-list")).toBeInTheDocument();
    expect(screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)).toEqual(["ALAnn Lee", "BBob"]);
    const row = screen.getByRole("button", { name: /Alpha/ });
    expect(row).toHaveTextContent("Shared by Ann Lee");
    expect(row).toHaveTextContent(new Date("2024-03-05T12:00:00Z").toLocaleDateString());
    expect(screen.getByRole("button", { name: /Gamma/ })).toHaveTextContent("Shared by Bob");
  });

  it("marks the selected row and calls onSelect; has no checkboxes or other controls", () => {
    const onSelect = jest.fn();
    render(<SharedTopicList items={items} selectedId="b" onSelect={onSelect} />);
    expect(screen.getByRole("button", { name: /Beta/ })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: /Alpha/ })).not.toHaveAttribute("aria-current");
    fireEvent.click(screen.getByRole("button", { name: /Gamma/ }));
    expect(onSelect).toHaveBeenCalledWith("c");
    expect(screen.queryAllByRole("checkbox")).toHaveLength(0);
    expect(screen.getAllByRole("button")).toHaveLength(3);
  });

  it("keeps each sharer's rows in their own section", () => {
    render(<SharedTopicList items={items} selectedId={null} onSelect={jest.fn()} />);
    const ann = screen.getByRole("region", { name: "Shared by Ann Lee" });
    expect(within(ann).getAllByRole("button")).toHaveLength(2);
  });
});
