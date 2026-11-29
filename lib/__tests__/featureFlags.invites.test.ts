describe("social.invites flag", () => {
  const ORIGINAL = process.env.NEXT_PUBLIC_FF_INVITES;
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_FF_INVITES;
    else process.env.NEXT_PUBLIC_FF_INVITES = ORIGINAL;
  });

  function load() {
    let mod!: typeof import("@/lib/featureFlags");
    jest.isolateModules(() => {
      mod = require("@/lib/featureFlags");
    });
    return mod;
  }

  it("is on by default", () => {
    delete process.env.NEXT_PUBLIC_FF_INVITES;
    expect(load().featureFlags.social.invites).toBe(true);
  });

  it('is off when env is "false"', () => {
    process.env.NEXT_PUBLIC_FF_INVITES = "false";
    expect(load().featureFlags.social.invites).toBe(false);
  });

  it("stays on for any other value", () => {
    process.env.NEXT_PUBLIC_FF_INVITES = "0";
    expect(load().featureFlags.social.invites).toBe(true);
  });
});
