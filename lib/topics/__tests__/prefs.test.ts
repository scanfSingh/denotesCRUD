import { NAV_COLLAPSED_KEY, readNavCollapsed, writeNavCollapsed } from "@/lib/topics/prefs";

describe("nav collapsed preference", () => {
  beforeEach(() => window.localStorage.clear());
  afterEach(() => jest.restoreAllMocks());

  it("uses the documented key", () => {
    expect(NAV_COLLAPSED_KEY).toBe("denotes.topics.navCollapsed");
  });

  it("defaults to false", () => {
    expect(readNavCollapsed()).toBe(false);
  });

  it("round-trips true and false as 1 and 0", () => {
    writeNavCollapsed(true);
    expect(window.localStorage.getItem(NAV_COLLAPSED_KEY)).toBe("1");
    expect(readNavCollapsed()).toBe(true);
    writeNavCollapsed(false);
    expect(window.localStorage.getItem(NAV_COLLAPSED_KEY)).toBe("0");
    expect(readNavCollapsed()).toBe(false);
  });

  it("swallows storage errors", () => {
    jest.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("denied");
    });
    jest.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("denied");
    });
    expect(readNavCollapsed()).toBe(false);
    expect(() => writeNavCollapsed(true)).not.toThrow();
  });
});
