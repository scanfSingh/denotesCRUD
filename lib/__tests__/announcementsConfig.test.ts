/** @jest-environment node */
import { readFileSync } from "fs";
import { join } from "path";
import { featureFlags } from "@/lib/featureFlags";
import { APP_INDEXES } from "@/lib/db/indexes";
import { FLAG_META } from "@/lib/admin/flagMeta";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");

describe("announcements config", () => {
  it("has the three flags, default on", () => {
    expect(featureFlags.announcements.enabled).toBe(true);
    expect(featureFlags.announcements.email).toBe(true);
    expect(featureFlags.navigation.announcements).toBe(true);
    for (const k of ["announcements.enabled", "announcements.email", "navigation.announcements"]) {
      expect(FLAG_META[k]).toBeDefined();
    }
  });

  it("has the unique send-log index and the list indexes", () => {
    expect(APP_INDEXES).toContainEqual({
      collection: "announcementEmails",
      keys: { announcementId: 1, userId: 1 },
      options: { unique: true },
    });
    expect(APP_INDEXES.filter((i) => i.collection === "announcements")).toHaveLength(2);
  });

  it("documents the flag env names and the cron", () => {
    for (const doc of ["FEATURE_FLAGS.md", "PRODUCTION_CHECKLIST.md"]) {
      for (const v of ["NEXT_PUBLIC_FF_ANNOUNCEMENTS", "NEXT_PUBLIC_FF_ANNOUNCEMENTS_EMAIL", "NEXT_PUBLIC_FF_NAV_ANNOUNCEMENTS"]) {
        expect(read(doc)).toContain(v);
      }
    }
    expect(read("FEATURE_FLAGS.md")).toContain("ANNOUNCEMENT_EMAIL_CAP");
    expect(read("vercel.json")).toContain("/api/cron/announcement-emails");
    expect(read("docs/LLD.md")).toContain("/admin/announcements");
  });
});
