import {
  TOPICS_MODE_STORAGE_KEY,
  buildTopicsHref,
  parseMode,
  resolveMode,
} from "@/lib/topics/mode";

describe("topics mode helpers", () => {
  it("uses the documented storage key", () => {
    expect(TOPICS_MODE_STORAGE_KEY).toBe("denotes.topics.mode");
  });

  describe("parseMode", () => {
    it("accepts view and edit only", () => {
      expect(parseMode("view")).toBe("view");
      expect(parseMode("edit")).toBe("edit");
      expect(parseMode("bogus")).toBeNull();
      expect(parseMode("")).toBeNull();
      expect(parseMode(null)).toBeNull();
      expect(parseMode(undefined)).toBeNull();
    });
  });

  describe("resolveMode", () => {
    it("defaults to edit with no URL mode and no stored preference", () => {
      expect(resolveMode({ viewEnabled: true })).toBe("edit");
      expect(resolveMode({ urlMode: null, stored: null, viewEnabled: true })).toBe("edit");
    });

    it("uses a valid URL mode", () => {
      expect(resolveMode({ urlMode: "edit", viewEnabled: true })).toBe("edit");
      expect(resolveMode({ urlMode: "view", viewEnabled: true })).toBe("view");
    });

    it("URL mode beats the stored preference, both ways", () => {
      expect(resolveMode({ urlMode: "view", stored: "edit", viewEnabled: true })).toBe("view");
      expect(resolveMode({ urlMode: "edit", stored: "view", viewEnabled: true })).toBe("edit");
    });

    it("uses the stored preference when the URL has no mode", () => {
      expect(resolveMode({ urlMode: null, stored: "view", viewEnabled: true })).toBe("view");
    });

    it("ignores an invalid URL mode and falls back to stored, then edit", () => {
      expect(resolveMode({ urlMode: "bogus", stored: "view", viewEnabled: true })).toBe("view");
      expect(resolveMode({ urlMode: "bogus", stored: "nope", viewEnabled: true })).toBe("edit");
      expect(resolveMode({ urlMode: "bogus", viewEnabled: true })).toBe("edit");
    });

    it("is always edit when the read-only mode is disabled", () => {
      expect(resolveMode({ urlMode: "view", stored: "view", viewEnabled: false })).toBe("edit");
    });
  });

  describe("buildTopicsHref", () => {
    it("builds links with mode and topicId", () => {
      expect(buildTopicsHref({ mode: "view", topicId: "t1" })).toBe("/topics?mode=view&topicId=t1");
      expect(buildTopicsHref({ mode: "view" })).toBe("/topics?mode=view");
      expect(buildTopicsHref({ mode: "edit", topicId: "abc" })).toBe("/topics?mode=edit&topicId=abc");
    });

    it("emits shared=1 between mode and topicId", () => {
      expect(buildTopicsHref({ mode: "view", shared: true })).toBe("/topics?mode=view&shared=1");
      expect(buildTopicsHref({ topicId: "x", shared: true, mode: "view" })).toBe(
        "/topics?mode=view&shared=1&topicId=x"
      );
      expect(buildTopicsHref({ mode: "view", shared: false })).toBe("/topics?mode=view");
    });

    it("returns the bare path with no options", () => {
      expect(buildTopicsHref()).toBe("/topics");
      expect(buildTopicsHref({})).toBe("/topics");
    });

    it("encodes unusual ids", () => {
      expect(buildTopicsHref({ topicId: "a b&c" })).toBe("/topics?topicId=a+b%26c");
    });
  });
});
