"use client";

import Link from "next/link";
import { createContext, useContext, type ReactNode } from "react";

const Published = createContext(false);

export function PrivacyLinkProvider({ published, children }: { published: boolean; children: ReactNode }) {
  return <Published.Provider value={published}>{children}</Published.Provider>;
}

/**
 * The one link to /privacy. Renders nothing while the page is not published. The form variant opens
 * a new tab, so nothing typed or chosen is lost.
 */
export default function PrivacyLink({ variant, className }: { variant: "footer" | "form"; className?: string }) {
  if (!useContext(Published)) return null;
  if (variant === "footer") {
    return (
      <Link href="/privacy" className={className}>
        Privacy
      </Link>
    );
  }
  return (
    <Link href="/privacy" target="_blank" className={className}>
      How denotes handles your data<span className="sr-only"> (opens in a new tab)</span>
    </Link>
  );
}
