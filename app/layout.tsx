import type { Metadata, Viewport } from "next";
import { Instrument_Sans } from "next/font/google";
import "@/styles/globals.css";
import SiteAnalytics from "./components/SiteAnalytics";
import Providers from "./providers";
import { getAllFeatureFlags } from "./feature-flags-actions";
import { getPublishedPrivacy } from "@/lib/privacy/settings";
import { DEFAULT_DESCRIPTION, DEFAULT_TITLE, SITE_NAME, SITE_URL } from "@/lib/seo/site";

const instrumentSans = Instrument_Sans({ 
  subsets: ["latin"],
  display: "swap",
  variable: "--font-instrument-sans",
});

// Indexing is opt-in: pages that should appear in search use publicPageMetadata() (lib/seo/metadata.ts).
export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: DEFAULT_TITLE,
    template: `%s | ${SITE_NAME}`,
  },
  description: DEFAULT_DESCRIPTION,
  authors: [{ name: SITE_NAME }],
  creator: SITE_NAME,
  publisher: SITE_NAME,

  // Robots
  robots: { index: false, follow: true },

  // Open Graph (the image comes from app/opengraph-image.tsx)
  openGraph: {
    type: "website",
    locale: "en_US",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
    siteName: SITE_NAME,
  },

  // Twitter
  twitter: {
    card: "summary_large_image",
    title: DEFAULT_TITLE,
    description: DEFAULT_DESCRIPTION,
  },

  // Icons - Next.js automatically uses favicon.ico, icon.svg, and apple-icon.svg from app folder
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [
      { url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" },
      { url: "/apple-icon.svg", type: "image/svg+xml" },
    ],
    shortcut: "/favicon.ico",
  },

  // Manifest
  manifest: "/manifest.json",

  // App-specific
  applicationName: SITE_NAME,
  appleWebApp: {
    capable: true,
    statusBarStyle: "black-translucent",
    title: SITE_NAME,
  },
  
  // Verification (add your verification codes)
  // verification: {
  //   google: "your-google-verification-code",
  //   yandex: "your-yandex-verification-code",
  // },

  // Category
  category: "productivity",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0a0a0f" },
  ],
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  userScalable: true,
};

// Feature flags now live in MongoDB (see lib/featureFlagOverrides.ts)
// and can be toggled by an admin at any time without a redeploy, so
// this layout has to hit the database on every request rather than
// being statically cached - hence the async component + force-dynamic.
// The read itself is a plain findOne cached in memory for ~30s per
// instance (never a write), so most requests do not touch the database.
export const dynamic = "force-dynamic";

// Server actions run under the limit of their page. This covers every page that
// makes AI calls or re-indexes notes; API routes do not inherit it.
export const maxDuration = 60;

export default async function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [flags, privacy] = await Promise.all([getAllFeatureFlags(), getPublishedPrivacy()]);

  return (
    <html lang="en" className={instrumentSans.variable}>
      <body className={instrumentSans.className}>
        <Providers flags={flags} privacyPublished={privacy !== null}>{children}</Providers>
        <SiteAnalytics />
      </body>
    </html>
  );
}
