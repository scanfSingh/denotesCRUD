/** @jest-environment node */
const mockFindOne = jest.fn();
jest.mock("@/lib/mongodb", () => ({
  __esModule: true,
  default: { connect: async () => ({ db: () => ({ collection: () => ({ findOne: mockFindOne }) }) }) },
}));
const mockLogError = jest.fn();
jest.mock("@/lib/logger", () => ({ logError: (...a: unknown[]) => mockLogError(...a) }));

import { FEATURE_CHECK_FAILED, FEATURE_OFF } from "@/lib/ai/messages";

const PATHS = ["interview.enabled", "ragChat.enabled"] as const;
const ENV = { "interview.enabled": "NEXT_PUBLIC_FF_INTERVIEW", "ragChat.enabled": "NEXT_PUBLIC_FF_RAG_CHAT" };
const savedEnv = { ...process.env };

/** The gate as a freshly started server sees it, with this environment default. */
function freshGate(path: (typeof PATHS)[number], envDefault: boolean) {
  jest.resetModules();
  process.env[ENV[path]] = String(envDefault);
  return (require("@/lib/featureGate") as typeof import("@/lib/featureGate")).featureGateResponse;
}
const store = (path: string, value?: boolean) => {
  const [group, key] = path.split(".");
  mockFindOne.mockResolvedValue({ _id: "featureFlags", flags: { [group]: value === undefined ? {} : { [key]: value } } });
};

beforeEach(() => {
  jest.resetAllMocks();
  jest.useFakeTimers();
});
afterEach(() => {
  jest.useRealTimers();
  process.env = { ...savedEnv };
});

describe.each(PATHS)("featureGateResponse(%s)", (path) => {
  it("is open when stored as on, even if the default is off", async () => {
    store(path, true);
    expect(await freshGate(path, false)(path)).toBeNull();
  });

  it("answers 404 when stored as off, even if the default is on", async () => {
    store(path, false);
    const res = await freshGate(path, true)(path);
    expect(res?.status).toBe(404);
    expect(await res?.json()).toEqual({ error: FEATURE_OFF[path] });
    expect(mockLogError).not.toHaveBeenCalled();
  });

  it("uses the default when the stored settings do not have the key", async () => {
    store(path);
    expect(await freshGate(path, true)(path)).toBeNull();
    expect((await freshGate(path, false)(path))?.status).toBe(404);
  });

  it.each([
    [true, undefined],
    [false, 404],
  ])("uses the last value read (%s) when the settings cannot be read", async (value, status) => {
    const gate = freshGate(path, !value);
    store(path, value);
    await gate(path);
    jest.advanceTimersByTime(31_000);
    mockFindOne.mockRejectedValue(new Error("down"));
    expect((await gate(path))?.status).toBe(status);
    expect(mockFindOne).toHaveBeenCalledTimes(2);
  });

  it.each([true, false])("answers 503 when nothing was ever read (default %s)", async (envDefault) => {
    mockFindOne.mockRejectedValue(new Error("down"));
    const res = await freshGate(path, envDefault)(path);
    expect(res?.status).toBe(503);
    expect(await res?.json()).toEqual({ error: FEATURE_CHECK_FAILED });
    expect(mockLogError).toHaveBeenCalledTimes(1);
  });
});
