/**
 * Public site URL, matching `metadataBase` in app/layout.tsx. Actions may pass a
 * request origin instead when available.
 */
export const SITE_URL = "https://denotes.co.in";

export const profileUrl = (slug: string, base: string = SITE_URL) => `${base}/u/${slug}`;

/** `version` is the card's `updatedAt`, so the URL changes on every save. The image ignores it. */
export const ogImageUrl = (slug: string, version?: Date, base: string = SITE_URL) => {
  const ms = version ? version.getTime() : NaN;
  return `${base}/u/${slug}/opengraph-image${Number.isFinite(ms) ? `?v=${ms.toString(36)}` : ""}`;
};

export const linkedInShareUrl = (url: string) =>
  `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;

export function linkedInAddToProfileUrl(args: { role: string; slug: string; verifiedAt: Date | string; base?: string }) {
  const d = new Date(args.verifiedAt);
  const params = [
    "startTask=CERTIFICATION_NAME",
    `name=${encodeURIComponent(`Job Ready – ${args.role}`.slice(0, 100))}`,
    "organizationName=denotes",
    `issueYear=${d.getUTCFullYear()}`,
    `issueMonth=${d.getUTCMonth() + 1}`,
    `certUrl=${encodeURIComponent(profileUrl(args.slug, args.base))}`,
    `certId=${encodeURIComponent(args.slug)}`,
  ];
  return `https://www.linkedin.com/profile/add?${params.join("&")}`;
}
