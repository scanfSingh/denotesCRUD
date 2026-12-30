"use client";

import { SessionProvider } from "next-auth/react";
import { ThemeProvider } from "./components/ThemeProvider";
import { FeatureFlagsProvider } from "./components/FeatureFlagsProvider";
import RagChatGate from "./components/RagChatGate";
import { PrivacyLinkProvider } from "./components/PrivacyLink";
import type { ReactNode } from "react";
import type { FeatureFlags } from "@/lib/featureFlags";

export default function Providers({
  children,
  flags,
  privacyPublished = false,
}: {
  children: ReactNode;
  flags: FeatureFlags;
  privacyPublished?: boolean;
}) {
  return (
    <SessionProvider>
      <FeatureFlagsProvider flags={flags}>
        <PrivacyLinkProvider published={privacyPublished}>
          <ThemeProvider>
            {children}
            <RagChatGate />
          </ThemeProvider>
        </PrivacyLinkProvider>
      </FeatureFlagsProvider>
    </SessionProvider>
  );
}
