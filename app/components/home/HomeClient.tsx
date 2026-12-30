"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import Logo from "../Logo";
import Navigation from "../Navigation";
import AuthLoader from "../AuthLoader";
import GuestHome from "./GuestHome";
import SignedInHome from "./SignedInHome";
import LinkedInLink from "../LinkedInLink";
import PrivacyLink from "../PrivacyLink";

/**
 * `guestOnServer` is set by app/page.tsx when the request has no session, so the landing page is in
 * the server-rendered HTML instead of a loader.
 */
export default function HomeClient({ guestOnServer = false }: { guestOnServer?: boolean }) {
  const { data: session, status } = useSession();

  // Don't show signed-out UI to a signed-in user while the session resolves.
  if (status === "loading") return guestOnServer ? <GuestHome /> : <AuthLoader />;
  if (status === "unauthenticated") return <GuestHome />;

  return (
    <>
      <Navigation />
      <div className="min-h-screen bg-slate-950 text-white overflow-hidden">
        {/* Background */}
        <div className="fixed inset-0 z-0">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_80%_60%_at_50%_-20%,rgba(59,130,246,0.12),transparent)]" />
          <div className="absolute top-0 right-0 w-[min(80vw,600px)] h-[min(80vw,600px)] bg-blue-500/[0.08] rounded-full blur-[100px]" />
          <div className="absolute bottom-0 left-0 w-[min(60vw,400px)] h-[min(60vw,400px)] bg-blue-400/[0.05] rounded-full blur-[80px]" />
          <div
            className="absolute inset-0 opacity-[0.02]"
            style={{
              backgroundImage: `linear-gradient(rgba(255,255,255,.15) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,.15) 1px, transparent 1px)`,
              backgroundSize: "48px 48px",
            }}
          />
        </div>

        <SignedInHome name={session?.user?.name} />

        {/* Footer */}
        <footer className="relative z-10 border-t border-white/[0.06] mt-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <Logo
                size={28}
                showWordmark
                wordmarkClassName="text-lg font-bold bg-gradient-to-r from-blue-400 to-sky-400 bg-clip-text text-transparent"
              />
              <div className="flex flex-wrap items-center justify-center gap-6 text-sm">
                <Link href="/crud" className="text-slate-400 hover:text-blue-400 transition-colors">Tasks</Link>
                <Link href="/topics" className="text-slate-400 hover:text-blue-400 transition-colors">Topics</Link>
                <Link href="/friends" className="text-slate-400 hover:text-blue-400 transition-colors">Friends</Link>
                <PrivacyLink variant="footer" className="text-slate-400 hover:text-blue-400 transition-colors" />
                <LinkedInLink className="text-slate-400 hover:text-blue-400 transition-colors" />
              </div>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
