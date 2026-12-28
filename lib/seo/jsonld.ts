import type { FeatureFlags } from "@/lib/featureFlags";
import { SITE_NAME, SITE_URL } from "./site";

/*
 * JSON-LD builders. Inputs are static text and feature-flag booleans only, never user data.
 * No ratings or reviews: there are none to report.
 */

/** WebSite, Organization and SoftwareApplication for the home page. */
export function siteGraph(flags: FeatureFlags) {
  const interviews = Boolean(flags.interview?.enabled);
  const features = [
    flags.topics?.enabled ? "Study topics with linked notes" : null,
    flags.notes?.tasks ? "Task list" : null,
    interviews ? "AI mock interviews based on your resume" : null,
    interviews && flags.interview?.progressTracking ? "Interview scores and progress" : null,
  ].filter((f): f is string => f !== null);
  const organisation = `${SITE_URL}/#organization`;

  return {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", "@id": `${SITE_URL}/#website`, name: SITE_NAME, url: SITE_URL, publisher: { "@id": organisation } },
      { "@type": "Organization", "@id": organisation, name: SITE_NAME, url: SITE_URL, logo: `${SITE_URL}/icons/icon-512.png` },
      {
        "@type": "SoftwareApplication",
        name: SITE_NAME,
        url: SITE_URL,
        description: interviews
          ? "Job preparation with study notes and AI mock interview practice."
          : "Job preparation with study topics and notes.",
        applicationCategory: "EducationalApplication",
        operatingSystem: "Web",
        offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
        ...(features.length ? { featureList: features } : {}),
      },
    ],
  };
}

/** FAQPage from the questions and answers that are visible on the page. */
export function faqPage(items: ReadonlyArray<{ question: string; answer: string }>) {
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(({ question, answer }) => ({
      "@type": "Question",
      name: question,
      acceptedAnswer: { "@type": "Answer", text: answer },
    })),
  };
}
