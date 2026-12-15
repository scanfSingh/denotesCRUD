/** @jest-environment node */
const mockFetch = jest.fn();
jest.mock("../client", () => {
  const actual = jest.requireActual("../client");
  return { ...actual, javaFetch: (...a: unknown[]) => mockFetch(...a) };
});
import { JavaApiHttpError } from "../client";
import { javaCreateNote, javaListNotes, javaGetNote, javaUpdateNote, javaDeleteNote, toNote } from "../notesClient";

const U = "507f1f77bcf86cd799439011";
beforeEach(() => mockFetch.mockReset());

describe("notesClient", () => {
  it("maps dates to Date, defaults text and omits absent optionals", () => {
    const n = toNote({ _id: "a", title: "T", createdAt: "2024-01-02T03:04:05Z" });
    expect(n).toEqual({ _id: "a", title: "T", content: "", summary: "", transcription: "", createdAt: new Date("2024-01-02T03:04:05Z") });
    expect("topicId" in n).toBe(false);
    expect("updatedAt" in n).toBe(false);
    expect(toNote({ _id: "a", title: "T", topicId: "tp" }).topicId).toBe("tp");
  });
  it("create posts with the notes slice and returns id", async () => {
    mockFetch.mockResolvedValue({ id: "n1" });
    expect(await javaCreateNote(U, { title: "x" })).toEqual({ id: "n1" });
    expect(mockFetch).toHaveBeenCalledWith({ method: "POST", path: "/api/v1/notes", userId: U, body: { title: "x" }, slice: "notes" });
  });
  it("create rejects an invalid response", async () => {
    mockFetch.mockResolvedValue(null);
    await expect(javaCreateNote(U, { title: "x" })).rejects.toThrow();
  });
  it("list maps every item and rejects non-arrays", async () => {
    mockFetch.mockResolvedValue([{ _id: "a", title: "A" }]);
    expect(await javaListNotes(U)).toHaveLength(1);
    mockFetch.mockResolvedValue({});
    await expect(javaListNotes(U)).rejects.toThrow();
  });
  it("get returns null on 404 and 400, rethrows others", async () => {
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(404, "x"));
    expect(await javaGetNote(U, "i")).toBeNull();
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(400, "x"));
    expect(await javaGetNote(U, "i")).toBeNull();
    mockFetch.mockRejectedValueOnce(new Error("net"));
    await expect(javaGetNote(U, "i")).rejects.toThrow("net");
  });
  it("update and delete use PUT/DELETE with encoded ids", async () => {
    mockFetch.mockResolvedValue(null);
    await javaUpdateNote(U, "a/b", { title: "t", topicId: null });
    expect(mockFetch).toHaveBeenLastCalledWith({ method: "PUT", path: "/api/v1/notes/a%2Fb", userId: U, body: { title: "t", topicId: null }, slice: "notes" });
    await javaDeleteNote(U, "z");
    expect(mockFetch).toHaveBeenLastCalledWith({ method: "DELETE", path: "/api/v1/notes/z", userId: U, slice: "notes" });
  });
});
