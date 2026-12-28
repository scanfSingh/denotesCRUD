import type { Metadata } from "next";
import { SITE_NAME, SITE_URL } from "./site";

export interface PublicPage {
  /** Full page title, used as is (the root "%s | denotes" template is not applied). */
  title: string;
  description: string;
  /** Path starting with "/". */
  path: string;
  /** Share image path or URL. */
  image: string;
}

/**
 * Metadata for an indexable page. Indexing is opt-in (the root layout is noindex), and Next merges
 * metadata shallowly, so every block is returned complete.
 */
export function publicPageMetadata({ title, description, path, image }: PublicPage): Metadata {
  const url = path === "/" ? SITE_URL : `${SITE_URL}${path}`;
  const images = [{ url: image, width: 1200, height: 630, alt: title }];
  return {
    title: { absolute: title },
    description,
    alternates: { canonical: url },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-video-preview": -1,
        "max-image-preview": "large",
        "max-snippet": -1,
      },
    },
    openGraph: { type: "website", locale: "en_US", siteName: SITE_NAME, url, title, description, images },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}
