import type { Metadata } from "next";
import { siteGraph } from "@/lib/seo/jsonld";
import { publicPageMetadata } from "@/lib/seo/metadata";
import { isSignedIn } from "@/lib/seo/session";
import { getAllFeatureFlags } from "./feature-flags-actions";
import HomeClient from "./components/home/HomeClient";
import JsonLd from "./components/JsonLd";

export async function generateMetadata(): Promise<Metadata> {
  const flags = await getAllFeatureFlags();
  return publicPageMetadata({
    ...(flags.interview?.enabled
      ? {
          title: "Get job ready with AI mock interview practice | denotes",
          description:
            "Prepare for your next job: practise AI mock interviews based on your resume, get feedback and keep your study notes in one place.",
        }
      : {
          title: "Job preparation notes and study topics | denotes",
          description:
            "Prepare for your next job with denotes: organise study topics, link related ideas and keep your notes in one place.",
        }),
    path: "/",
    image: "/opengraph-image",
  });
}

export default async function Home() {
  const signedIn = await isSignedIn();
  return (
    <>
      {!signedIn && <JsonLd data={siteGraph(await getAllFeatureFlags())} />}
      <HomeClient guestOnServer={!signedIn} />
    </>
  );
}
