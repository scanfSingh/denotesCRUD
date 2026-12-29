import { readFileSync } from "fs";
import { join } from "path";
import { FLAG_META } from "@/lib/admin/flagMeta";

describe("interview.finishRecovery flag", () => {
  const ORIGINAL = process.env.NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY;
  afterEach(() => {
    if (ORIGINAL === undefined) delete process.env.NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY;
    else process.env.NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY = ORIGINAL;
  });

  function load() {
    let mod!: typeof import("@/lib/featureFlags");
    jest.isolateModules(() => {
      mod = require("@/lib/featureFlags");
    });
    return mod;
  }

  it("is on by default and for other values", () => {
    delete process.env.NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY;
    expect(load().featureFlags.interview.finishRecovery).toBe(true);
    process.env.NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY = "true";
    expect(load().featureFlags.interview.finishRecovery).toBe(true);
  });

  it('is off for "false"', () => {
    process.env.NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY = "false";
    expect(load().featureFlags.interview.finishRecovery).toBe(false);
  });

  it("has its admin label and need, and is documented", () => {
    expect(FLAG_META["interview.finishRecovery"]).toEqual({
      label: "Finish or continue interrupted interviews",
      needs: ["interview.enabled"],
    });
    const docs = readFileSync(join(process.cwd(), "FEATURE_FLAGS.md"), "utf8");
    const entry = docs.split("\n").find((l) => l.includes("NEXT_PUBLIC_FF_INTERVIEW_FINISH_RECOVERY"));
    expect(entry).toContain('"Continue (M min left)"');
  });
});
