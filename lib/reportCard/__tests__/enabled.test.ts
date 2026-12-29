/** @jest-environment node */
export {};

const mockFlags = jest.fn();
jest.mock("@/lib/featureFlagOverrides", () => ({ getFeatureFlags: () => mockFlags() }));

const db = (over: { reportCard?: boolean; enabled?: boolean; progressTracking?: boolean; jobReadyVerdict?: boolean } = {}) => {
  const { reportCard = true, ...interview } = over;
  return {
    jobReady: { reportCard },
    interview: { enabled: true, progressTracking: true, jobReadyVerdict: true, ...interview },
  };
};

const load = (env: { interview?: string; reportCard?: string } = {}) => {
  jest.resetModules();
  delete process.env.NEXT_PUBLIC_FF_INTERVIEW;
  delete process.env.NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD;
  if (env.interview !== undefined) process.env.NEXT_PUBLIC_FF_INTERVIEW = env.interview;
  if (env.reportCard !== undefined) process.env.NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD = env.reportCard;
  return require("../enabled") as typeof import("../enabled");
};

const both = async (gates: ReturnType<typeof load>) => [
  await gates.isReportCardEnabled(),
  await gates.isPublicReportCardEnabled(),
];

afterEach(() => {
  delete process.env.NEXT_PUBLIC_FF_INTERVIEW;
  delete process.env.NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD;
});

describe("report card gates", () => {
  it("are off when the admin turns Report Card off, even with the env default on", async () => {
    mockFlags.mockResolvedValue(db({ reportCard: false }));
    expect(await both(load({ interview: "true" }))).toEqual([false, false]);
  });
  it("are on when the admin flags are on, even with env interview unset", async () => {
    mockFlags.mockResolvedValue(db());
    expect(await both(load())).toEqual([true, true]);
  });
  it.each(["enabled", "progressTracking", "jobReadyVerdict"])("with interview.%s off, only the public gate stays on", async (flag) => {
    mockFlags.mockResolvedValue(db({ [flag]: false }));
    expect(await both(load({ interview: "true" }))).toEqual([false, true]);
  });
  it.each([
    [{ interview: "true" }, [true, true]],
    [{}, [false, true]],
    [{ interview: "true", reportCard: "false" }, [false, false]],
  ])("use the env defaults %j when the flags cannot be read", async (env, expected) => {
    mockFlags.mockRejectedValue(new Error("db down"));
    expect(await both(load(env))).toEqual(expected);
  });
});
