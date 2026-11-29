import SharedTopicsRedirect from "../page";

const mockRedirect = jest.fn();
jest.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

const run = (topicId?: string | string[]) =>
  SharedTopicsRedirect({ searchParams: Promise.resolve({ topicId }) });

beforeEach(() => mockRedirect.mockReset());

describe("/shared-topics redirect", () => {
  it("redirects to the Shared source in Topics", async () => {
    await run();
    expect(mockRedirect).toHaveBeenCalledWith("/topics?mode=view&shared=1");
  });

  it("forwards a 24-hex topicId", async () => {
    const id = "64b7f0c2a1b2c3d4e5f60718";
    await run(id);
    expect(mockRedirect).toHaveBeenCalledWith(`/topics?mode=view&shared=1&topicId=${id}`);
  });

  it("forwards the first of repeated topicId params", async () => {
    const id = "64b7f0c2a1b2c3d4e5f60718";
    await run([id, "other"]);
    expect(mockRedirect).toHaveBeenCalledWith(`/topics?mode=view&shared=1&topicId=${id}`);
  });

  it.each(["abc", "../evil", "64b7f0c2a1b2c3d4e5f6071", "64b7f0c2a1b2c3d4e5f60718&x=1", "https://evil.test", ""])(
    "drops an invalid topicId (%s)",
    async (bad) => {
      await run(bad);
      expect(mockRedirect).toHaveBeenCalledWith("/topics?mode=view&shared=1");
    }
  );
});
