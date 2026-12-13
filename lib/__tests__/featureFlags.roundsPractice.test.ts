describe("interview.roundsPractice flag", () => {
  const ORIGINAL = process.env.NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE;
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE;
    else process.env.NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE = ORIGINAL;
  });

  function load() {
    let mod!: typeof import("@/lib/featureFlags");
    jest.isolateModules(() => {
      mod = require("@/lib/featureFlags");
    });
    return mod;
  }

  it("is off by default", () => {
    delete process.env.NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE;
    expect(load().featureFlags.interview.roundsPractice).toBe(false);
  });

  it('is off for "false" and "1"', () => {
    process.env.NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE = "false";
    expect(load().featureFlags.interview.roundsPractice).toBe(false);
    process.env.NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE = "1";
    expect(load().featureFlags.interview.roundsPractice).toBe(false);
  });

  it('is on only for "true"', () => {
    process.env.NEXT_PUBLIC_FF_INTERVIEW_ROUNDS_PRACTICE = "true";
    expect(load().featureFlags.interview.roundsPractice).toBe(true);
  });
});
