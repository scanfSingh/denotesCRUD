/** @jest-environment node */
const mockFetch = jest.fn();
jest.mock("../client", () => {
  const actual = jest.requireActual("../client");
  return { ...actual, javaFetch: (...a: unknown[]) => mockFetch(...a) };
});
import { JavaApiHttpError } from "../client";
import { javaCreateTopic, javaListTopics, javaGetTopic, javaUpdateTopic, javaDeleteTopic, toTopic } from "../topicsClient";

const U = "507f1f77bcf86cd799439011";
beforeEach(() => mockFetch.mockReset());

describe("topicsClient", () => {
  it("maps dates to Date and omits absent optional keys", () => {
    const t = toTopic({ _id: "a", title: "T", createdAt: "2024-01-02T03:04:05Z", linkedTopics: ["b"] });
    expect(t.createdAt).toEqual(new Date("2024-01-02T03:04:05Z"));
    expect(t).toEqual({ _id: "a", title: "T", description: "", linkedTopics: ["b"], createdAt: expect.any(Date) });
    expect("parentTopicId" in t).toBe(false);
    expect("updatedAt" in t).toBe(false);
  });
  it("keeps cv fields", () => {
    expect(toTopic({ _id: "a", title: "T", source: "cv", cvKey: "k" })).toMatchObject({ source: "cv", cvKey: "k" });
  });
  it("create posts and returns id", async () => {
    mockFetch.mockResolvedValue({ id: "n1" });
    expect(await javaCreateTopic(U, { title: "x" })).toEqual({ id: "n1" });
    expect(mockFetch).toHaveBeenCalledWith({ method: "POST", path: "/api/v1/topics", userId: U, body: { title: "x" } });
  });
  it("list maps every item", async () => {
    mockFetch.mockResolvedValue([{ _id: "a", title: "A" }]);
    expect(await javaListTopics(U)).toHaveLength(1);
  });
  it("get returns null on 404 and 400, rethrows others", async () => {
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(404, "x"));
    expect(await javaGetTopic(U, "i")).toBeNull();
    mockFetch.mockRejectedValueOnce(new JavaApiHttpError(400, "x"));
    expect(await javaGetTopic(U, "i")).toBeNull();
    mockFetch.mockRejectedValueOnce(new Error("net"));
    await expect(javaGetTopic(U, "i")).rejects.toThrow("net");
  });
  it("update uses PUT and delete returns cv info", async () => {
    mockFetch.mockResolvedValueOnce(null);
    await javaUpdateTopic(U, "i", { title: "t" });
    expect(mockFetch.mock.calls[0][0]).toMatchObject({ method: "PUT", path: "/api/v1/topics/i" });
    mockFetch.mockResolvedValueOnce({ source: "cv", cvKey: "k" });
    expect(await javaDeleteTopic(U, "i")).toEqual({ source: "cv", cvKey: "k" });
    mockFetch.mockResolvedValueOnce(null);
    expect(await javaDeleteTopic(U, "i")).toEqual({});
  });
  it("delete passes cvKeys through", async () => {
    mockFetch.mockResolvedValueOnce({ cvKeys: ["a", "b"] });
    expect(await javaDeleteTopic(U, "i")).toEqual({ cvKeys: ["a", "b"] });
  });
});
