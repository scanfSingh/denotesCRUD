import { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo/site";
import { getAllFeatureFlags } from "./feature-flags-actions";
import { getPublishedPrivacy } from "@/lib/privacy/settings";

// Feature flags live in the database, so this cannot be prerendered at build time.
export const dynamic = "force-dynamic";

/** Public, indexable pages only. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const flags = await getAllFeatureFlags();
  const entries: MetadataRoute.Sitemap = [{ url: SITE_URL, changeFrequency: "weekly", priority: 1 }];
  if (flags.interview?.enabled) {
    entries.push({ url: `${SITE_URL}/mock-interview`, changeFrequency: "monthly", priority: 0.8 });
  }
  if (await getPublishedPrivacy()) {
    entries.push({ url: `${SITE_URL}/privacy`, changeFrequency: "yearly", priority: 0.3 });
  }
  return entries;
}
