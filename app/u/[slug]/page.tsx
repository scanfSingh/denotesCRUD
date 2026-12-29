import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { isPublicReportCardEnabled } from "@/lib/reportCard/enabled";
import { getRequestIp, limitReportCardPage } from "@/lib/reportCard/rateLimit";
import { getActiveReportCardBySlug } from "@/lib/reportCard/store";
import { ogImageUrl, profileUrl } from "@/lib/reportCard/urls";
import Logo from "@/app/components/Logo";
import ReportCardView from "./ReportCardView";

type Params = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  const card = (await isPublicReportCardEnabled()) ? await getActiveReportCardBySlug(slug).catch(() => null) : null;
  if (!card) return { title: { absolute: "Report card | denotes" }, robots: { index: false, follow: false } };
  const title = `${card.displayName} is job ready | denotes`;
  const description = `${card.role}: verified average ${card.displayAverage}/10 across the last 5 mock interviews.`;
  const image = ogImageUrl(slug, card.updatedAt);
  return {
    title: { absolute: title },
    description,
    robots: { index: false, follow: false },
    alternates: { canonical: profileUrl(slug) },
    openGraph: { title, description, url: profileUrl(slug), type: "profile", images: [{ url: image, width: 1200, height: 627 }] },
    twitter: { card: "summary_large_image", title, description, images: [image] },
  };
}

export default async function ReportCardPage({ params }: Params) {
  if (!(await isPublicReportCardEnabled())) notFound();
  const { slug } = await params;
  const ip = getRequestIp(await headers());
  const allowed = await limitReportCardPage(ip);
  if (!allowed) {
    return (
      <main className="min-h-screen bg-slate-950 px-4 py-16 text-center text-slate-100">
        <h1 className="text-xl font-semibold">Too many requests</h1>
        <p className="mt-2 text-sm text-slate-300">Please wait a minute and try again.</p>
      </main>
    );
  }
  const card = await getActiveReportCardBySlug(slug);
  if (!card) notFound();
  return (
    <main className="min-h-screen bg-slate-950 px-4 py-8 sm:py-12">
      <header className="mx-auto mb-6 flex max-w-2xl items-center justify-between text-sm text-slate-300">
        <Logo size={28} showWordmark wordmarkClassName="font-bold text-slate-50" />
        <span>denotes.co.in/u/{card.slug}</span>
      </header>
      <ReportCardView card={card} />
    </main>
  );
}
