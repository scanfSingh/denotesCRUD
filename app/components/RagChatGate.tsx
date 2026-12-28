"use client";

import dynamic from "next/dynamic";
import { useSession } from "next-auth/react";
import { useFeatureFlags } from "./FeatureFlagsProvider";

// Loaded on demand so visitors who can never see the assistant don't download it or its sanitiser.
const RagChatWidget = dynamic(() => import("./RagChatWidget"), { ssr: false });

export default function RagChatGate() {
  const { status } = useSession();
  const { ragChat } = useFeatureFlags();
  if (status !== "authenticated" || !ragChat.enabled) return null;
  return (
    <div className="print:hidden">
      <RagChatWidget />
    </div>
  );
}
