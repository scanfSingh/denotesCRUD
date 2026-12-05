describe("report card flag", () => {
  const load = (value?: string) => {
    jest.resetModules();
    process.env.NEXT_PUBLIC_FF_INTERVIEW = "true"; // dependency; off by default
    if (value === undefined) delete process.env.NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD;
    else process.env.NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD = value;
    return {
      flags: require("@/lib/featureFlags").featureFlags,
      enabled: require("../enabled").isReportCardEnabled as () => boolean,
    };
  };
  afterEach(() => {
    delete process.env.NEXT_PUBLIC_FF_JOB_READY_REPORT_CARD;
    delete process.env.NEXT_PUBLIC_FF_INTERVIEW;
  });

  it("is on by default", () => {
    const { flags, enabled } = load();
    expect(flags.jobReady.reportCard).toBe(true);
    expect(enabled()).toBe(true);
  });
  it("is off with env false", () => {
    const { flags, enabled } = load("false");
    expect(flags.jobReady.reportCard).toBe(false);
    expect(enabled()).toBe(false);
  });
});
