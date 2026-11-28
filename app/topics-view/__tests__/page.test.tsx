import TopicsViewRedirect from "@/app/topics-view/page";

const mockRedirect = jest.fn((url: string) => {
  throw new Error(`NEXT_REDIRECT:${url}`);
});
jest.mock("next/navigation", () => ({
  redirect: (url: string) => mockRedirect(url),
}));

let mockViewPage = true;
jest.mock("@/lib/featureFlags", () => ({
  featureFlags: {
    topics: {
      get viewPage() {
        return mockViewPage;
      },
    },
  },
}));

const run = async (sp: { topicId?: string | string[] }) => {
  await expect(TopicsViewRedirect({ searchParams: Promise.resolve(sp) })).rejects.toThrow("NEXT_REDIRECT");
};

beforeEach(() => {
  mockRedirect.mockClear();
  mockViewPage = true;
});

describe("/topics-view redirect", () => {
  it("redirects to /topics?mode=view", async () => {
    await run({});
    expect(mockRedirect).toHaveBeenCalledWith("/topics?mode=view");
  });

  it("forwards topicId", async () => {
    await run({ topicId: "abc" });
    expect(mockRedirect).toHaveBeenCalledWith("/topics?mode=view&topicId=abc");
  });

  it("redirects to /topics when the read-only mode is disabled", async () => {
    mockViewPage = false;
    await run({ topicId: "abc" });
    expect(mockRedirect).toHaveBeenCalledWith("/topics");
  });
});
