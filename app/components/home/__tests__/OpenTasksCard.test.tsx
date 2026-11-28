import { useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import OpenTasksCard from "../OpenTasksCard";
import { toggleTask, type Task } from "@/app/actions";

let flags: Record<string, Record<string, boolean>>;
jest.mock("../../FeatureFlagsProvider", () => ({ useFeatureFlags: () => flags }));
jest.mock("@/app/actions", () => ({ toggleTask: jest.fn() }));

const mockToggle = toggleTask as jest.Mock;

const task = (id: string, completed = false): Task => ({ _id: id, title: `Task ${id}`, description: "", completed });

function Harness({
  initial,
  status = "ready",
  onRetry = jest.fn(),
}: {
  initial: Task[];
  status?: "ready" | "loading" | "error";
  onRetry?: () => void;
}) {
  const [data, setData] = useState(initial);
  return <OpenTasksCard tasks={{ status, data }} setTasks={setData} onRetry={onRetry} />;
}

beforeEach(() => {
  flags = { notes: { tasks: true } };
  mockToggle.mockReset().mockResolvedValue({ success: true });
});

describe("OpenTasksCard", () => {
  it("shows up to 4 open tasks as labelled checkboxes and a '+ N more' link", () => {
    render(<Harness initial={[task("1"), task("2"), task("3"), task("4"), task("5"), task("6"), task("7", true)]} />);
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    expect(screen.getByRole("checkbox", { name: "Task 1" })).not.toBeChecked();
    expect(screen.queryByRole("checkbox", { name: "Task 5" })).toBeNull();
    expect(screen.getByRole("link", { name: "+ 2 more" })).toHaveAttribute("href", "/crud");
    expect(screen.getByRole("link", { name: "All tasks" })).toHaveAttribute("href", "/crud");
    expect(screen.getByRole("region", { name: "Open tasks" })).toBeInTheDocument();
  });

  it("has no '+ N more' link with 4 or fewer open tasks", () => {
    render(<Harness initial={[task("1"), task("2")]} />);
    expect(screen.queryByText(/more/)).toBeNull();
  });

  it("keeps the ticked row visible and checked and calls toggleTask with the current state", async () => {
    let finish!: (v: { success: boolean }) => void;
    mockToggle.mockReturnValue(new Promise((r) => (finish = r)));
    render(<Harness initial={[task("1"), task("2")]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 1" }));
    expect(screen.getByRole("checkbox", { name: "Task 1" })).toBeChecked();
    expect(screen.getByText("Task 1")).toHaveClass("line-through");
    expect(mockToggle).toHaveBeenCalledWith("1", false);
    await act(async () => finish({ success: true }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Task 1" })).toBeChecked();
    expect(screen.getByRole("checkbox", { name: "Task 2" })).not.toBeChecked();
  });

  it("updates the shared task data at once so tile counts move", async () => {
    let latest: Task[] = [];
    function Probe() {
      const [data, setData] = useState([task("1"), task("2")]);
      latest = data;
      return <OpenTasksCard tasks={{ status: "ready", data }} setTasks={setData} onRetry={jest.fn()} />;
    }
    render(<Probe />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 1" }));
    expect(latest.filter((t) => t.completed).map((t) => t._id)).toEqual(["1"]);
    await waitFor(() => expect(mockToggle).toHaveBeenCalled());
  });

  it("reopens a just-ticked task with toggleTask(id, true) when unticked", async () => {
    render(<Harness initial={[task("1"), task("2")]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 1" }));
    await waitFor(() => expect(mockToggle).toHaveBeenCalledTimes(1));
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 1" }));
    expect(screen.getByRole("checkbox", { name: "Task 1" })).not.toBeChecked();
    expect(mockToggle).toHaveBeenLastCalledWith("1", true);
  });

  it("does not pull in further tasks when one is ticked", () => {
    render(<Harness initial={[task("1"), task("2"), task("3"), task("4"), task("5")]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 1" }));
    expect(screen.getAllByRole("checkbox")).toHaveLength(4);
    expect(screen.queryByRole("checkbox", { name: "Task 5" })).toBeNull();
    expect(screen.getByRole("link", { name: "+ 1 more" })).toBeInTheDocument();
  });

  it("reverts to unchecked with an alert when the action returns success: false", async () => {
    mockToggle.mockResolvedValue({ success: false, error: "nope" });
    render(<Harness initial={[task("1"), task("2"), task("3")]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 2" }));
    expect(await screen.findByRole("alert")).toHaveTextContent('Couldn\'t complete "Task 2"');
    const boxes = screen.getAllByRole("checkbox");
    expect(boxes.map((b) => b.parentElement?.textContent)).toEqual(["Task 1", "Task 2", "Task 3"]);
    expect(boxes[1]).not.toBeChecked();
  });

  it("reverts to unchecked with an alert when the action throws", async () => {
    mockToggle.mockRejectedValue(new Error("boom"));
    render(<Harness initial={[task("1"), task("2")]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 1" }));
    await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent('"Task 1"'));
    expect(screen.getByRole("checkbox", { name: "Task 1" })).not.toBeChecked();
  });

  it("clears an earlier failure alert on the next attempt", async () => {
    mockToggle.mockResolvedValueOnce({ success: false }).mockResolvedValueOnce({ success: true });
    render(<Harness initial={[task("1"), task("2")]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 1" }));
    await screen.findByRole("alert");
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 2" }));
    await waitFor(() => expect(screen.queryByRole("alert")).toBeNull());
  });

  it("shows All caught up when nothing is open", () => {
    render(<Harness initial={[task("1", true)]} />);
    expect(screen.getByText(/all caught up/i)).toBeInTheDocument();
  });

  it("keeps the last ticked task visible rather than showing All caught up", async () => {
    render(<Harness initial={[task("1")]} />);
    fireEvent.click(screen.getByRole("checkbox", { name: "Task 1" }));
    expect(screen.getByRole("checkbox", { name: "Task 1" })).toBeChecked();
    expect(screen.queryByText(/all caught up/i)).toBeNull();
    await waitFor(() => expect(mockToggle).toHaveBeenCalled());
  });

  it("shows a skeleton while loading", () => {
    render(<Harness initial={[]} status="loading" />);
    expect(screen.getByTestId("tasks-skeleton")).toHaveAttribute("aria-busy", "true");
  });

  it("shows an error with Retry", () => {
    const onRetry = jest.fn();
    render(<Harness initial={[]} status="error" onRetry={onRetry} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/couldn't load/i);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("renders nothing when tasks are disabled", () => {
    flags.notes.tasks = false;
    const { container } = render(<Harness initial={[task("1")]} />);
    expect(container).toBeEmptyDOMElement();
  });
});
