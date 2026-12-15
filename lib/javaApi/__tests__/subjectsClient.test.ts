/** @jest-environment node */
const mockFetch = jest.fn();
jest.mock("../client", () => {
  const actual = jest.requireActual("../client");
  return { ...actual, javaFetch: (...a: unknown[]) => mockFetch(...a) };
});
import { JavaApiHttpError } from "../client";
import { javaCreateSubject, javaListSubjects, javaGetSubject, javaUpdateSubject, javaDeleteSubject, toSubject } from "../subjectsClient";

const U = "507f1f77bcf86cd799439011";
const input = { title: "t", description: "", color: "#6366f1" };
beforeEach(() => mockFetch.mockReset());

describe("subjectsClient", () => {
  it("maps dates to Date, applies || defaults and sets source only for cv", () => {
    const s = toSubject({ _id: "a", title: "T", description: "", color: "", createdAt: "2024-01-02T03:04:05Z" });
    expect(s).toEqual({ _id: "a", title: "T", description: "", color: "#6366f1", createdAt: new Date("2024-01-02T03:04:05Z") });
    expect("source" in s).toBe(false);
    expect("updatedAt" in s).toBe(false);
    expect(toSubject({ _id: "a", title: "T", source: "cv" }).source).toBe("cv");
  });
  it("create posts with the subjects slice and returns id", async () => {
    mockFetch.mockResolvedValue({ id: "s1" });
    expect(await javaCreateSubject(U, input)).toEqual({ id: "s1" });
    expect(mockFetch).toHaveBeenCalledWith({ method: "POST", path: "/api/v1/subjects", userId: U, body: input, slice: "subjects" });
  });
  it("create rejects an invalid response", async () => {
    mockFetch.mockResolvedValue(null);
    await expect(javaCreateSubject(U, input)).rejects.toThrow();
  });
  it("list maps items and rejects non-arrays", async () => {
    mockFetch.mockResolvedValue([{ _id: "a", title: "A" }]);
    expect(await javaListSubjects(U)).toHaveLength(1);
    mockFetch.mockResolvedValue({});
    await expect(javaListSubjects(U)).rejects.toThrow();
  });
  it("get returns null on 404 and 400, rethrows others", async () => {
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(404, "x"));
    expect(await javaGetSubject(U, "i")).toBeNull();
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(400, "x"));
    expect(await javaGetSubject(U, "i")).toBeNull();
    mockFetch.mockRejectedValueOnce(new Error("net"));
    await expect(javaGetSubject(U, "i")).rejects.toThrow("net");
  });
  it("update and delete use PUT/DELETE with encoded ids", async () => {
    mockFetch.mockResolvedValue(null);
    await javaUpdateSubject(U, "a/b", input);
    expect(mockFetch).toHaveBeenLastCalledWith({ method: "PUT", path: "/api/v1/subjects/a%2Fb", userId: U, body: input, slice: "subjects" });
    await javaDeleteSubject(U, "z");
    expect(mockFetch).toHaveBeenLastCalledWith({ method: "DELETE", path: "/api/v1/subjects/z", userId: U, slice: "subjects" });
  });
});
