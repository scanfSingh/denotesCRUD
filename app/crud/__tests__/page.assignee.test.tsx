import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";

const mockGetTasks = jest.fn();
const mockUpdateTask = jest.fn();
const mockGetFriends = jest.fn();

jest.mock("../../actions", () => ({
  createTask: jest.fn(),
  getTasks: (...a: unknown[]) => mockGetTasks(...a),
  updateTask: (...a: unknown[]) => mockUpdateTask(...a),
  deleteTask: jest.fn(),
  toggleTask: jest.fn(),
  getFriendsForSharing: (...a: unknown[]) => mockGetFriends(...a),
}));
jest.mock("../../components/ProtectedRoute", () => ({ __esModule: true, default: ({ children }: { children: React.ReactNode }) => <>{children}</> }));
jest.mock("../../components/Navigation", () => ({ __esModule: true, default: () => null }));

import CrudPage from "../page";

const NOTE = "Only the task creator can change this.";
const task = (isCreator: boolean) => ({ _id: "t1", title: "T", description: "", completed: false, assignedTo: "u9", assignedToName: "Sam", isCreator });

async function openEdit(isCreator: boolean) {
  mockGetTasks.mockResolvedValue([task(isCreator)]);
  const view = render(<CrudPage />);
  fireEvent.click(await screen.findByTitle("Edit"));
  await waitFor(() => expect(mockGetFriends).toHaveBeenCalled());
  return { ...view, form: view.container.querySelector("form") as HTMLFormElement };
}

const submit = async (form: HTMLFormElement) => {
  fireEvent.click(within(form).getByRole("button", { name: "Update Task" }));
  await waitFor(() => expect(mockUpdateTask).toHaveBeenCalled());
  return mockUpdateTask.mock.calls[0][1] as FormData;
};

beforeEach(() => {
  jest.clearAllMocks();
  mockUpdateTask.mockResolvedValue({ success: true });
  mockGetFriends.mockResolvedValue([{ _id: "u1", name: "Alice", maskedEmail: "a***@x.org" }]);
});

it("shows an assignee the assignee as read-only text and submits the unchanged id", async () => {
  const { form } = await openEdit(false);
  expect(within(form).queryByRole("combobox")).toBeNull();
  expect(within(form).getByText("Sam")).toBeInTheDocument();
  expect(within(form).getByText(NOTE)).toBeInTheDocument();
  expect((await submit(form)).get("assignedTo")).toBe("u9");
});

it("shows a creator the current assignee selected when not among friends", async () => {
  const { form } = await openEdit(true);
  const select = within(form).getByRole("combobox") as HTMLSelectElement;
  await waitFor(() => expect(select.options).toHaveLength(3));
  expect(select.value).toBe("u9");
  expect(select.selectedOptions[0].textContent).toBe("Sam");
  expect(within(form).queryByText(NOTE)).toBeNull();
  expect((await submit(form)).get("assignedTo")).toBe("u9");
});

it("lets the creator unassign", async () => {
  const { form } = await openEdit(true);
  fireEvent.change(within(form).getByRole("combobox"), { target: { value: "" } });
  expect((await submit(form)).has("assignedTo")).toBe(false);
});
