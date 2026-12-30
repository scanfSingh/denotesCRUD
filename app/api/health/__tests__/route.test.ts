/** @jest-environment node */
const mockConnect = jest.fn();
const mockCommand = jest.fn();
jest.mock("@/lib/mongodb", () => ({ __esModule: true, default: { connect: () => mockConnect() } }));
const mockLogWarn = jest.fn();
jest.mock("@/lib/logger", () => ({ logWarn: (...a: unknown[]) => mockLogWarn(...a) }));
const mockAuth = jest.fn();
jest.mock("@/lib/auth", () => ({ auth: () => mockAuth() }));
const mockGetFlags = jest.fn();
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockGetFlags() }));

let route: typeof import("../route");
const stall = () => new Promise<never>(() => {});

async function expectReply(res: Response, status: number) {
  expect(res.status).toBe(status);
  expect(await res.text()).toBe(status === 200 ? '{"status":"ok"}' : '{"status":"not ok"}');
  expect(res.headers.get("Cache-Control")).toBe("no-store");
}

beforeEach(() => {
  jest.resetModules();
  jest.resetAllMocks();
  jest.useFakeTimers();
  mockConnect.mockResolvedValue({ db: () => ({ command: mockCommand }) });
  mockCommand.mockResolvedValue({ ok: 1 });
  route = require("../route");
});
afterEach(() => jest.useRealTimers());

describe("GET /api/health", () => {
  it("answers 200 after one ping, without the session or flags", async () => {
    await expectReply(await route.GET(), 200);
    expect(mockCommand.mock.calls).toEqual([[{ ping: 1 }, { signal: expect.any(AbortSignal) }]]);
    expect(mockAuth).not.toHaveBeenCalled();
    expect(mockGetFlags).not.toHaveBeenCalled();
    expect(jest.getTimerCount()).toBe(0);
  });

  it("is never rendered ahead of time", () => {
    expect(route.dynamic).toBe("force-dynamic");
  });

  it.each([
    ["connecting", mockConnect],
    ["the ping", mockCommand],
  ])("answers 503 without details when %s fails", async (_name, step) => {
    step.mockRejectedValue(new Error("db-host.example refused"));
    await expectReply(await route.GET(), 503);
    expect(mockLogWarn).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["connecting", mockConnect],
    ["the ping", mockCommand],
  ])("answers 503 at 7 seconds when %s hangs", async (_name, step) => {
    step.mockImplementation(stall);
    let done = false;
    const reply = route.GET().finally(() => { done = true; });
    await jest.advanceTimersByTimeAsync(6_999);
    expect(done).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await expectReply(await reply, 503);
  });

  it("stops the ping at the time limit, so it does not keep its connection", async () => {
    mockCommand.mockImplementation(stall);
    const reply = route.GET();
    await jest.advanceTimersByTimeAsync(6_999);
    const { signal } = mockCommand.mock.calls[0][1];
    expect(signal.aborted).toBe(false);
    await jest.advanceTimersByTimeAsync(1);
    await reply;
    expect(signal.aborted).toBe(true);
  });

  it("ignores a failure that arrives after the time limit", async () => {
    const unhandled = jest.fn();
    process.on("unhandledRejection", unhandled);
    try {
      mockConnect.mockImplementation(() => new Promise((_ok, no) => setTimeout(() => no(new Error("late")), 9_000)));
      const reply = route.GET();
      await jest.advanceTimersByTimeAsync(10_000);
      await expectReply(await reply, 503);
      jest.useRealTimers();
      await new Promise((r) => setImmediate(r));
      expect(unhandled).not.toHaveBeenCalled();
    } finally {
      process.off("unhandledRejection", unhandled);
    }
  });

  it("makes one check for ten requests at once", async () => {
    const replies = await Promise.all(Array.from({ length: 10 }, () => route.GET()));
    for (const res of replies) await expectReply(res, 200);
    expect(mockConnect).toHaveBeenCalledTimes(1);
    expect(mockCommand).toHaveBeenCalledTimes(1);
  });

  it("shares a good result for 30 seconds, then checks again", async () => {
    await route.GET();
    mockCommand.mockRejectedValue(new Error("down"));
    jest.advanceTimersByTime(29_999);
    await expectReply(await route.GET(), 200);
    expect(mockCommand).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await expectReply(await route.GET(), 503);
    expect(mockCommand).toHaveBeenCalledTimes(2);
  });

  it("shares a bad result for 30 seconds from the start of its check, then recovers", async () => {
    mockConnect.mockImplementationOnce(stall);
    const first = route.GET();
    await jest.advanceTimersByTimeAsync(7_000);
    await expectReply(await first, 503);
    jest.advanceTimersByTime(22_999);
    await expectReply(await route.GET(), 503);
    expect(mockConnect).toHaveBeenCalledTimes(1);
    jest.advanceTimersByTime(1);
    await expectReply(await route.GET(), 200);
    expect(mockConnect).toHaveBeenCalledTimes(2);
  });
});

// Keeps these names out of the global scope.
export {};
