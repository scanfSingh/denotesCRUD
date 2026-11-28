import { useState } from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import EditorPane, { type TopicFormData } from "@/app/topics/components/EditorPane";

jest.mock("@/app/components/RichTextEditor", () => ({
  __esModule: true,
  default: ({ content, onChange }: { content: string; onChange: (h: string) => void }) => (
    <textarea data-testid="rte" value={content} onChange={(e) => onChange(e.target.value)} />
  ),
}));

const t = (id: string, title: string, extra = {}) => ({ _id: id, title, description: "", linkedTopics: [] as string[], ...extra });
const topics = [
  t("a", "Root A", { subjectId: "s1", description: "<p>x</p>", updatedAt: new Date("2024-02-03T10:00:00Z") }),
  t("b", "Child B", { parentTopicId: "a" }),
  t("c", "Other C"),
];
const subjects = [{ _id: "s1", title: "Math", description: "", color: "#111111" }];

function Harness({
  mode = "edit",
  topic = topics[0],
  initial,
  isDirty = false,
  onSubmit = jest.fn((e: React.FormEvent) => e.preventDefault()),
  onDiscard = jest.fn(),
  onSelectTopic = jest.fn(),
  onSelectSubject = jest.fn(),
}: {
  mode?: "create" | "edit";
  topic?: (typeof topics)[number] | null;
  initial?: TopicFormData;
  isDirty?: boolean;
  onSubmit?: (e: React.FormEvent) => void;
  onDiscard?: () => void;
  onSelectTopic?: (id: string) => void;
  onSelectSubject?: (id: string) => void;
}) {
  const [form, setForm] = useState<TopicFormData>(
    initial ?? { title: topic?.title ?? "", description: topic?.description ?? "", parentTopicId: "", subjectId: "s1" }
  );
  return (
    <EditorPane
      mode={mode}
      topic={topic}
      topics={topics}
      subjects={subjects}
      formData={form}
      onChange={setForm}
      isDirty={isDirty}
      onSubmit={onSubmit}
      onDiscard={onDiscard}
      onSelectTopic={onSelectTopic}
      onSelectSubject={onSelectSubject}
    />
  );
}

describe("EditorPane", () => {
  it("labels the title, subject, parent topic and description controls", () => {
    render(<Harness />);
    expect(screen.getByLabelText("Title")).toHaveValue("Root A");
    expect(screen.getByLabelText("Subject")).toHaveValue("s1");
    expect(screen.getByLabelText("Parent topic")).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Description" })).toBeInTheDocument();
    expect(screen.getByTestId("rte")).toHaveValue("<p>x</p>");
  });

  it("edit mode: breadcrumb with subject and ancestors as buttons, Save changes, Discard", () => {
    const onSelectTopic = jest.fn();
    const onSelectSubject = jest.fn();
    render(
      <Harness
        topic={topics[1]}
        initial={{ title: "Child B", description: "", parentTopicId: "a", subjectId: "" }}
        onSelectTopic={onSelectTopic}
        onSelectSubject={onSelectSubject}
      />
    );
    const crumbs = within(screen.getByRole("navigation", { name: "Breadcrumb" }));
    fireEvent.click(crumbs.getByRole("button", { name: "Math" })); // inherited from the parent
    expect(onSelectSubject).toHaveBeenCalledWith("s1");
    fireEvent.click(crumbs.getByRole("button", { name: "Root A" }));
    expect(onSelectTopic).toHaveBeenCalledWith("a");
    expect(crumbs.getByText("Child B")).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("button", { name: "Save changes" })).toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "New topic" })).toBeNull();
  });

  it("create mode: New topic heading and breadcrumb, Create topic and Cancel", () => {
    const onDiscard = jest.fn();
    render(
      <Harness mode="create" topic={null} initial={{ title: "", description: "", parentTopicId: "", subjectId: "" }} onDiscard={onDiscard} />
    );
    expect(screen.getByRole("heading", { name: "New topic" })).toBeInTheDocument();
    expect(within(screen.getByRole("navigation", { name: "Breadcrumb" })).getByText("New topic")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Create topic" })).toBeInTheDocument();
    expect(screen.queryByText(/^Last updated/)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onDiscard).toHaveBeenCalled();
  });

  it("shows Unsaved changes and enables Discard only when dirty", () => {
    const onDiscard = jest.fn();
    const { rerender } = render(<Harness onDiscard={onDiscard} />);
    expect(screen.queryByText("Unsaved changes")).toBeNull();
    expect(screen.getByRole("button", { name: "Discard" })).toBeDisabled();
    rerender(<Harness onDiscard={onDiscard} isDirty />);
    expect(screen.getByText("Unsaved changes")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Discard" }));
    expect(onDiscard).toHaveBeenCalled();
  });

  it("shows Last updated only when the topic has updatedAt", () => {
    const { unmount } = render(<Harness />);
    expect(screen.getByText(`Last updated ${new Date("2024-02-03T10:00:00Z").toLocaleString()}`)).toBeInTheDocument();
    unmount();
    render(<Harness topic={topics[2]} />);
    expect(screen.queryByText(/Last updated/)).toBeNull();
  });

  it("the footer is sticky", () => {
    render(<Harness />);
    expect(screen.getByRole("button", { name: "Save changes" }).parentElement!.parentElement!.className).toContain("sticky bottom-0");
  });

  it("submits the form through the Save button", () => {
    const onSubmit = jest.fn((e: React.FormEvent) => e.preventDefault());
    render(<Harness onSubmit={onSubmit} />);
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it("updates the form through title, subject and description edits", () => {
    render(<Harness />);
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "New title" } });
    expect(screen.getByLabelText("Title")).toHaveValue("New title");
    fireEvent.change(screen.getByLabelText("Subject"), { target: { value: "" } });
    expect(screen.getByLabelText("Subject")).toHaveValue("");
    fireEvent.change(screen.getByTestId("rte"), { target: { value: "<p>y</p>" } });
    expect(screen.getByTestId("rte")).toHaveValue("<p>y</p>");
  });

  it("changes the parent through the selector and excludes the topic and its descendants", () => {
    render(<Harness />);
    fireEvent.click(screen.getByLabelText("Parent topic"));
    const list = within(screen.getByLabelText("Search parent topics").closest("div.absolute") as HTMLElement);
    expect(list.queryByText("Root A")).toBeNull();
    expect(list.queryByText("Child B")).toBeNull();
    fireEvent.click(list.getByText("Other C"));
    expect(screen.getByLabelText("Parent topic")).toHaveTextContent("Other C");
  });
});
