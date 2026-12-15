/** @jest-environment node */
const mockFetch = jest.fn();
jest.mock("../client", () => {
  const actual = jest.requireActual("../client");
  return { ...actual, javaFetch: (...a: unknown[]) => mockFetch(...a) };
});
import { javaLinkTopics, javaUnlinkTopics } from "../topicLinksClient";

const U = "507f1f77bcf86cd799439011";
beforeEach(() => mockFetch.mockReset().mockResolvedValue(null));

describe("topicLinksClient", () => {
  it("link posts both ids with the topicLinks slice", async () => {
    await javaLinkTopics(U, "a", "b");
    expect(mockFetch).toHaveBeenCalledWith({ method: "POST", path: "/api/v1/topic-links", userId: U, body: { topicId: "a", linkedTopicId: "b" }, slice: "topicLinks" });
  });
  it("unlink deletes with encoded path ids", async () => {
    await javaUnlinkTopics(U, "a/b", "c");
    expect(mockFetch).toHaveBeenCalledWith({ method: "DELETE", path: "/api/v1/topic-links/a%2Fb/c", userId: U, slice: "topicLinks" });
  });
  it("propagates errors", async () => {
    mockFetch.mockRejectedValue(new Error("x"));
    await expect(javaLinkTopics(U, "a", "b")).rejects.toThrow("x");
  });
});
