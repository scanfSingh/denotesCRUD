import type { Metadata } from "next";
import { faqPage } from "@/lib/seo/jsonld";
import { cvRemovalWay } from "@/lib/privacy/cvRemoval";
import { getPublishedPrivacy } from "@/lib/privacy/settings";
import { publicPageMetadata } from "@/lib/seo/metadata";
import { isSignedIn } from "@/lib/seo/session";
import { getAllFeatureFlags } from "../feature-flags-actions";
import JsonLd from "../components/JsonLd";
import MockInterviewLanding from "../components/mockInterview/MockInterviewLanding";
import { getLandingContent } from "../components/mockInterview/landingContent";

/** Seconds. Also applies to the page's server actions; must stay a literal for the build to read it. */
export const maxDuration = 60;

export async function generateMetadata(): Promise<Metadata> {
  const flags = await getAllFeatureFlags();
  if (!flags.interview?.enabled) return { title: "Mock Interview", robots: { index: false, follow: true } };
  return publicPageMetadata({
    title: "Free AI Mock Interview Practice Online | denotes",
    description:
      "Practise a free AI mock interview online. Upload your resume, answer questions for your role and get a score with clear feedback.",
    path: "/mock-interview",
    image: "/mock-interview/opengraph-image",
  });
}

/**
 * Signed-out visitors get the public landing page in place of the app (same URL); signed-in users get
 * the interview app, which keeps its own ProtectedRoute and server-side session checks.
 */
export default async function MockInterviewLayout({ children }: { children: React.ReactNode }) {
  const flags = await getAllFeatureFlags();
  if (!flags.interview?.enabled || (await isSignedIn())) return children;
  // Worked out once, so the page and its structured data cannot differ.
  const removalWay = cvRemovalWay(flags, (await getPublishedPrivacy()) !== null);
  return (
    <>
      <JsonLd data={faqPage(getLandingContent(flags, removalWay).faq)} />
      <MockInterviewLanding flags={flags} removalWay={removalWay} />
    </>
  );
}
