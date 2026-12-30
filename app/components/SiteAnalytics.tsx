"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/react";
import { cleanEventUrl } from "@/lib/analytics/cleanEventUrl";

function beforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
  const url = cleanEventUrl(event.url);
  return url === null ? null : { ...event, url };
}

/** Page analytics. A client component, because the layout cannot pass a function. */
export default function SiteAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
