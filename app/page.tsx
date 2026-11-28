"use client";

import Link from "next/link";
import { useSession } from "next-auth/react";
import { useEffect, useState } from "react";
import { testDatabaseConnection } from "./actions";
import Logo from "./components/Logo";
import Navigation from "./components/Navigation";
import SignedInHome from "./components/home/SignedInHome";

export default function Home() {
  const { data: session, status } = useSession();
  const [isConnected, setIsConnected] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function checkConnection() {
      const connected = await testDatabaseConnection();
      setIsConnected(connected);
      setLoading(false);
    }
    checkConnection();
  }, []);

  // Features data for landing page
  const features = [
    {
      icon: (
        <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
        </svg>
      ),
      title: "Task Management",
      description: "Organize, prioritize, and track your tasks with an intuitive interface. Never miss a deadline again.",
      color: "from-blue-500 to-cyan-500",
      bg: "bg-blue-500/10",
      text: "text-blue-400",
    },
    {
      icon: (
        <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 010 2.828l-7 7a2 2 0 01-2.828 0l-7-7A1.994 1.994 0 013 12V7a4 4 0 014-4z" />
        </svg>
      ),
      title: "Topic Organization",
      description: "Build a hierarchical knowledge base with nested topics and rich descriptions. Your ideas, structured.",
      color: "from-violet-500 to-purple-500",
      bg: "bg-violet-500/10",
      text: "text-violet-400",
    },
    {
      icon: (
        <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0z" />
        </svg>
      ),
      title: "Collaborative Sharing",
      description: "Share your knowledge with friends and colleagues. Learn from shared insights and grow together.",
      color: "from-fuchsia-500 to-pink-500",
      bg: "bg-fuchsia-500/10",
      text: "text-fuchsia-400",
    },
    {
      icon: (
        <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
        </svg>
      ),
      title: "Smart Linking",
      description: "Connect related topics and tasks. Create a web of knowledge that grows with your ideas.",
      color: "from-amber-500 to-orange-500",
      bg: "bg-amber-500/10",
      text: "text-amber-400",
    },
    {
      icon: (
        <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
        </svg>
      ),
      title: "Rich Content",
      description: "Add formatted text, images, and more to your notes. Express your ideas without limitations.",
      color: "from-blue-500 to-indigo-500",
      bg: "bg-blue-500/10",
      text: "text-blue-400",
    },
    {
      icon: (
        <svg className="w-8 h-8" fill="none" stroke="currentColor" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
        </svg>
      ),
      title: "Secure & Private",
      description: "Your data is protected with enterprise-grade security. Your notes stay private, always.",
      color: "from-rose-500 to-red-500",
      bg: "bg-rose-500/10",
      text: "text-rose-400",
    },
  ];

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

        {/* Hero - only for guests */}
        {status !== "authenticated" && (
          <header className="relative z-10">
            <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 pt-16 sm:pt-20 pb-14 sm:pb-18">
              <div className="flex flex-col items-center text-center">
                <div className="flex flex-wrap items-center justify-center gap-3 mb-8">
                  {loading ? (
                    <span role="status" aria-live="polite" className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white/[0.06] text-slate-400 text-xs font-medium">
                      <span className="w-1.5 h-1.5 rounded-full bg-slate-500 animate-pulse motion-reduce:animate-none" />
                      Connecting…
                    </span>
                  ) : isConnected ? (
                    <span role="status" aria-live="polite" className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 text-blue-400 text-xs font-medium border border-blue-500/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-blue-400" />
                      Connected
                    </span>
                  ) : (
                    <span role="status" aria-live="polite" className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-red-500/10 text-red-400 text-xs font-medium border border-red-500/20">
                      <span className="w-1.5 h-1.5 rounded-full bg-red-400" />
                      Connection failed
                    </span>
                  )}
                </div>

                <Logo size={72} className="block mx-auto mb-6" />
                <h1 className="text-6xl sm:text-7xl md:text-8xl font-black tracking-tight mb-5">
                  <span className="bg-gradient-to-r from-blue-300 via-sky-300 to-blue-400 bg-clip-text text-transparent">
                    denotes
                  </span>
                </h1>
                <p className="text-lg sm:text-xl text-slate-300 max-w-xl mx-auto mb-2">
                  Notes, tasks, and knowledge — in one place.
                </p>
                <p className="text-sm text-slate-500 max-w-md mx-auto mb-10">
                  Organize, collaborate, and build your personal knowledge base.
                </p>

                <div className="flex flex-wrap justify-center gap-3">
                  <Link
                    href="/login"
                    className="inline-flex items-center gap-2.5 px-7 py-3.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl transition-colors"
                  >
                    Get started
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                    </svg>
                  </Link>
                  <Link
                    href="/app-demo"
                    className="inline-flex items-center gap-2.5 px-6 py-3.5 bg-white/5 hover:bg-white/10 border border-white/10 text-white font-medium rounded-xl transition-colors"
                  >
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M14.752 11.168l-3.197-2.132A1 1 0 0010 9.87v4.263a1 1 0 001.555.832l3.197-2.132a1 1 0 000-1.664z" />
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                    </svg>
                    Demo
                  </Link>
                </div>
              </div>
            </div>
          </header>
        )}

        {/* Main Content */}
        {status === "authenticated" ? (
          <SignedInHome name={session?.user?.name} />
        ) : (
          /* Features for guests */
          <section className="relative z-10 max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <div className="text-center mb-12">
              <p className="text-blue-400 font-medium text-xs uppercase tracking-wider mb-3">Features</p>
              <h2 className="text-3xl sm:text-4xl font-bold text-white mb-3">
                One workspace for notes, tasks & knowledge
              </h2>
              <p className="text-slate-400 text-base max-w-xl mx-auto">
                Capture, organize, and share — without the clutter.
              </p>
            </div>

            <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {features.map((feature) => (
                <div
                  key={feature.title}
                  className="group p-6 rounded-xl bg-white/[0.04] border border-white/[0.08] hover:border-blue-500/20 hover:-translate-y-0.5 hover:shadow-lg hover:shadow-black/20 transition-all duration-200"
                >
                  <div className={`w-12 h-12 rounded-lg ${feature.bg} flex items-center justify-center mb-4 ${feature.text}`}>
                    {feature.icon}
                  </div>
                  <h3 className="font-semibold text-white mb-2">{feature.title}</h3>
                  <p className="text-sm text-slate-500 leading-relaxed">{feature.description}</p>
                </div>
              ))}
            </div>

            <div className="mt-14 text-center">
              <Link
                href="/login"
                className="inline-flex items-center gap-2 px-6 py-3 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl transition-colors"
              >
                Start for free
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </Link>
              <p className="mt-3 text-slate-500 text-xs">No credit card required</p>
            </div>
          </section>
        )}

        {/* Closing CTA - guests only */}
        {status !== "authenticated" && (
          <section className="relative z-10 max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pb-8">
            <div className="rounded-2xl border border-blue-500/20 bg-gradient-to-br from-blue-500/[0.08] via-white/[0.03] to-transparent p-8 sm:p-10 text-center">
              <h2 className="text-2xl sm:text-3xl font-bold text-white mb-3">Ready to bring your notes together?</h2>
              <p className="text-slate-400 text-sm sm:text-base max-w-md mx-auto mb-6">
                Create your free account and start capturing notes, tasks and ideas in minutes.
              </p>
              <Link
                href="/login"
                className="inline-flex items-center gap-2.5 px-7 py-3.5 bg-blue-600 hover:bg-blue-500 text-white font-semibold rounded-xl transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950"
              >
                Get started
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 7l5 5m0 0l-5 5m5-5H6" />
                </svg>
              </Link>
            </div>
          </section>
        )}

        {/* Footer */}
        <footer className="relative z-10 border-t border-white/[0.06] mt-16">
          <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
              <Logo
                size={28}
                showWordmark
                wordmarkClassName="text-lg font-bold bg-gradient-to-r from-blue-400 to-sky-400 bg-clip-text text-transparent"
              />
              <div className="flex items-center gap-6 text-sm">
                {status === "authenticated" ? (
                  <>
                    <Link href="/crud" className="text-slate-400 hover:text-blue-400 transition-colors">Tasks</Link>
                    <Link href="/topics" className="text-slate-400 hover:text-blue-400 transition-colors">Topics</Link>
                    <Link href="/friends" className="text-slate-400 hover:text-blue-400 transition-colors">Friends</Link>
                    <Link href="/shared-topics" className="text-slate-400 hover:text-blue-400 transition-colors">Shared</Link>
                  </>
                ) : (
                  <>
                    <Link href="/login" className="text-slate-400 hover:text-blue-400 transition-colors">Sign in</Link>
                    <Link href="/app-demo" className="text-slate-400 hover:text-blue-400 transition-colors">Demo</Link>
                  </>
                )}
              </div>
            </div>
          </div>
        </footer>
      </div>
    </>
  );
}
