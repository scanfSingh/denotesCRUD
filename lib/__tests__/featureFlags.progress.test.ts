describe("interview.progressTracking flag", () => {
  const ORIGINAL = process.env.NEXT_PUBLIC_FF_INTERVIEW_PROGRESS;
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_FF_INTERVIEW_PROGRESS;
    else process.env.NEXT_PUBLIC_FF_INTERVIEW_PROGRESS = ORIGINAL;
  });

  function load() {
    let mod!: typeof import("@/lib/featureFlags");
    jest.isolateModules(() => {
      mod = require("@/lib/featureFlags");
    });
    return mod;
  }

  it("is on by default", () => {
    delete process.env.NEXT_PUBLIC_FF_INTERVIEW_PROGRESS;
    expect(load().featureFlags.interview.progressTracking).toBe(true);
  });

  it('is off when env is "false"', () => {
    process.env.NEXT_PUBLIC_FF_INTERVIEW_PROGRESS = "false";
    expect(load().featureFlags.interview.progressTracking).toBe(false);
  });

  it("is listed for the admin dashboard", () => {
    expect(load().listToggleableFlags().map((f) => f.path)).toContain("interview.progressTracking");
  });
});

describe("interview.homeProgress flag", () => {
  const ORIGINAL = process.env.NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS;
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS;
    else process.env.NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS = ORIGINAL;
  });

  function load() {
    let mod!: typeof import("@/lib/featureFlags");
    jest.isolateModules(() => {
      mod = require("@/lib/featureFlags");
    });
    return mod;
  }

  it("is on by default", () => {
    delete process.env.NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS;
    expect(load().featureFlags.interview.homeProgress).toBe(true);
  });

  it('is off when env is "false"', () => {
    process.env.NEXT_PUBLIC_FF_INTERVIEW_HOME_PROGRESS = "false";
    expect(load().featureFlags.interview.homeProgress).toBe(false);
  });

  it("is listed for the admin dashboard", () => {
    expect(load().listToggleableFlags().map((f) => f.path)).toContain("interview.homeProgress");
  });
});
