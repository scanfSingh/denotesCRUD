/** @jest-environment node */
const mockFetch = jest.fn();
jest.mock("../client", () => {
  const actual = jest.requireActual("../client");
  return { ...actual, javaFetch: (...a: unknown[]) => mockFetch(...a) };
});
import { javaCreateTask, javaListTasks, javaUpdateTask, javaSetTaskCompleted, javaDeleteTask, toTask } from "../tasksClient";

const U = "507f1f77bcf86cd799439011";
const input = { title: "t", description: "" };
beforeEach(() => mockFetch.mockReset());

describe("tasksClient", () => {
  it("maps dates to Date, omits absent optionals and does not default description", () => {
    const t = toTask({ _id: "a", title: "T", completed: false, deadline: "1970-01-01T00:00:00Z", createdAt: "2024-01-02T03:04:05Z" });
    expect(t.deadline).toEqual(new Date(0));
    expect(t.description).toBeUndefined();
    for (const k of ["assignedTo", "assignedToName", "createdBy", "createdByName", "updatedAt"]) expect(k in t).toBe(false);
  });
  it("maps every optional field when present", () => {
    const t = toTask({ _id: "a", title: "T", description: "d", completed: true, assignedTo: "x", assignedToName: "X", createdBy: "y", createdByName: "Y" });
    expect(t).toMatchObject({ assignedTo: "x", assignedToName: "X", createdBy: "y", createdByName: "Y", completed: true, description: "d" });
  });
  it("create posts with the tasks slice and returns id and notify", async () => {
    const notify = { to: "a@b.c", toName: "A", fromName: "B" };
    mockFetch.mockResolvedValue({ id: "t1", notify });
    expect(await javaCreateTask(U, { ...input, deadlineMs: 0 })).toEqual({ id: "t1", notify });
    expect(mockFetch).toHaveBeenCalledWith({ method: "POST", path: "/api/v1/tasks", userId: U, body: { ...input, deadlineMs: 0 }, slice: "tasks" });
  });
  it("create without notify, or with a malformed one, has none", async () => {
    mockFetch.mockResolvedValue({ id: "t1" });
    expect((await javaCreateTask(U, input)).notify).toBeUndefined();
    mockFetch.mockResolvedValue({ id: "t1", notify: { to: 1 } });
    expect((await javaCreateTask(U, input)).notify).toBeUndefined();
  });
  it("create rejects an invalid response", async () => {
    mockFetch.mockResolvedValue(null);
    await expect(javaCreateTask(U, input)).rejects.toThrow();
  });
  it("list maps items and rejects non-arrays", async () => {
    mockFetch.mockResolvedValue([{ _id: "a", title: "A", completed: false }]);
    expect(await javaListTasks(U)).toHaveLength(1);
    mockFetch.mockResolvedValue(null);
    await expect(javaListTasks(U)).rejects.toThrow();
  });
  it("update returns notify and encodes the id", async () => {
    mockFetch.mockResolvedValue({ notify: { to: "a@b.c", toName: "A", fromName: "B" } });
    expect((await javaUpdateTask(U, "a/b", { ...input, completed: true })).notify?.to).toBe("a@b.c");
    expect(mockFetch).toHaveBeenLastCalledWith({ method: "PUT", path: "/api/v1/tasks/a%2Fb", userId: U, body: { ...input, completed: true }, slice: "tasks" });
    mockFetch.mockResolvedValue({});
    expect((await javaUpdateTask(U, "z", input)).notify).toBeUndefined();
    mockFetch.mockResolvedValue(null);
    expect((await javaUpdateTask(U, "z", input)).notify).toBeUndefined();
  });
  it("toggle sends the target value; delete uses DELETE", async () => {
    mockFetch.mockResolvedValue(null);
    await javaSetTaskCompleted(U, "z", true);
    expect(mockFetch).toHaveBeenLastCalledWith({ method: "PUT", path: "/api/v1/tasks/z/completed", userId: U, body: { completed: true }, slice: "tasks" });
    await javaDeleteTask(U, "z");
    expect(mockFetch).toHaveBeenLastCalledWith({ method: "DELETE", path: "/api/v1/tasks/z", userId: U, slice: "tasks" });
  });
});
