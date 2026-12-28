import { MetadataRoute } from "next";
import { SITE_URL } from "@/lib/seo/site";

// Feature flags live in the database, so this cannot be prerendered at build time.
export const dynamic = "force-dynamic";

/** Public, indexable pages only. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  return [{ url: SITE_URL, changeFrequency: "weekly", priority: 1 }];
}
