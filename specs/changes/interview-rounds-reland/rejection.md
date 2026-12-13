# Rejection: interview-rounds-reland

Failed gates: 3 (criterion 10), 4 (docs). Gates 1, 2, 5 (283 suites / 2879 tests), 6 (tsc, build) pass.

## Issues
1. FEATURE_FLAGS.md (roundsPractice entry, line ~96) still says `default **on**; set to "false" to turn off`. Code is `=== "true"` (lib/featureFlags.ts:121). Rewrite to: default **off**; set to exactly `"true"` to default it on, or enable it from /admin/flags. Keep the rest (server reads the DB value; env fallback is off).
2. FEATURE_FLAGS.md (interview.video entry, line ~91) was wrongly edited to "default **off** ... set to exactly "true"". Code is `!== "false"` (lib/featureFlags.ts:94), so video is default ON. Restore the original main wording for this line (`git diff main -- FEATURE_FLAGS.md` should then only touch the roundsPractice line). It looks like the intended edit landed on the wrong line.

Criterion 10 requires FEATURE_FLAGS.md to state the default is OFF and point the owner to /admin/flags; at present it states the opposite and misdocuments an unrelated flag.
