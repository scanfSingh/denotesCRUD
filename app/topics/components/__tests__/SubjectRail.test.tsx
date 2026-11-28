import { render, screen, fireEvent } from "@testing-library/react";
import SubjectRail from "@/app/topics/components/SubjectRail";

const subjects = [
  { _id: "s1", title: "Math", description: "", color: "#ff0000" },
  { _id: "s2", title: "Art", description: "" },
];
const counts = { all: 5, bySubject: { s1: 3, s2: 0 }, unassigned: 2 };

describe("SubjectRail", () => {
  it("renders All, each subject and Unassigned with counts and aria-pressed", () => {
    render(<SubjectRail subjects={subjects} counts={counts} active="s1" onSelect={jest.fn()} />);
    expect(screen.getByRole("navigation", { name: "Subjects" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^All/ })).toHaveTextContent("All topics5");
    expect(screen.getByRole("button", { name: /Math/ })).toHaveTextContent("3");
    expect(screen.getByRole("button", { name: /Math/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /Art/ })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: /Unassigned/ })).toHaveTextContent("2");
    expect(screen.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("calls onSelect with null, a subject id, or 'unassigned'", () => {
    const onSelect = jest.fn();
    render(<SubjectRail subjects={subjects} counts={counts} active={null} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: /Math/ }));
    fireEvent.click(screen.getByRole("button", { name: /Unassigned/ }));
    fireEvent.click(screen.getByRole("button", { name: /^All/ }));
    expect(onSelect.mock.calls.map((c) => c[0])).toEqual(["s1", "unassigned", null]);
  });

  it("hides Unassigned when there are none and when showUnassigned is false", () => {
    const { rerender } = render(
      <SubjectRail subjects={subjects} counts={{ ...counts, unassigned: 0 }} active={null} onSelect={jest.fn()} />
    );
    expect(screen.queryByRole("button", { name: /Unassigned/ })).toBeNull();
    rerender(<SubjectRail subjects={subjects} counts={counts} active={null} onSelect={jest.fn()} showUnassigned={false} />);
    expect(screen.queryByRole("button", { name: /Unassigned/ })).toBeNull();
  });

  it("shows Add Subject only when onAddSubject is given", () => {
    const onAdd = jest.fn();
    const { rerender } = render(<SubjectRail subjects={subjects} counts={counts} active={null} onSelect={jest.fn()} />);
    expect(screen.queryByRole("button", { name: "Add Subject" })).toBeNull();
    rerender(<SubjectRail subjects={subjects} counts={counts} active={null} onSelect={jest.fn()} onAddSubject={onAdd} />);
    fireEvent.click(screen.getByRole("button", { name: "Add Subject" }));
    expect(onAdd).toHaveBeenCalled();
  });

  it("is a vertical list at lg and a scrolling chip row below, with 44px targets", () => {
    render(<SubjectRail subjects={subjects} counts={counts} active={null} onSelect={jest.fn()} />);
    const row = screen.getByRole("button", { name: /^All/ }).parentElement!;
    expect(row.className).toContain("overflow-x-auto");
    expect(row.className).toContain("lg:flex-col");
    expect(screen.getByRole("button", { name: /^All/ }).className).toContain("min-h-11");
  });
});
