import { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo/site";
import { getAllFeatureFlags } from "./feature-flags-actions";

// Feature flags live in the database, so this cannot be prerendered at build time.
export const dynamic = "force-dynamic";

/** Public, indexable pages only. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const flags = await getAllFeatureFlags();
  const entries: MetadataRoute.Sitemap = [{ url: SITE_URL, changeFrequency: "weekly", priority: 1 }];
  if (flags.interview?.enabled) {
    entries.push({ url: `${SITE_URL}/mock-interview`, changeFrequency: "monthly", priority: 0.8 });
  }
  return entries;
}
