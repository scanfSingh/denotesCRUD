import { render, screen, fireEvent } from "@testing-library/react";
import SubjectPanel from "@/app/topics/components/SubjectPanel";

const t = (id: string, title: string, extra = {}) => ({ _id: id, title, description: "", linkedTopics: [] as string[], ...extra });
const subject = { _id: "s1", title: "Math", description: "Numbers", color: "#123456", createdAt: new Date("2024-01-02") };

describe("SubjectPanel", () => {
  it("shows the subject, its topics, and fires edit/delete/select handlers", () => {
    const h = { onEdit: jest.fn(), onDelete: jest.fn(), onSelectTopic: jest.fn(), onAddTopic: jest.fn() };
    render(<SubjectPanel subject={subject} topics={[t("a", "Algebra", { subjectId: "s1" }), t("b", "Other")]} {...h} />);
    expect(screen.getByRole("heading", { name: "Math", level: 2 })).toBeInTheDocument();
    expect(screen.getByText("Numbers")).toBeInTheDocument();
    expect(screen.getByText(`Created ${new Date("2024-01-02").toLocaleDateString()}`)).toBeInTheDocument();
    expect(screen.getByText("Topics in this Subject")).toBeInTheDocument();
    expect(screen.queryByText("Other")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Algebra" }));
    expect(h.onSelectTopic).toHaveBeenCalledWith("a");
    fireEvent.click(screen.getByRole("button", { name: "Edit subject" }));
    fireEvent.click(screen.getByRole("button", { name: "Delete subject" }));
    expect(h.onEdit).toHaveBeenCalled();
    expect(h.onDelete).toHaveBeenCalled();
  });

  it("shows the empty state with Add Topic and a no-description note", () => {
    const onAddTopic = jest.fn();
    render(
      <SubjectPanel subject={{ ...subject, description: "" }} topics={[]} onEdit={jest.fn()} onDelete={jest.fn()} onSelectTopic={jest.fn()} onAddTopic={onAddTopic} />
    );
    expect(screen.getByText("No description provided.")).toBeInTheDocument();
    expect(screen.getByText("No topics in this subject yet")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add Topic" }));
    expect(onAddTopic).toHaveBeenCalled();
  });
});
