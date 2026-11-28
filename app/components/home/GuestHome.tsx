"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useFeatureFlags } from "../FeatureFlagsProvider";
import Logo from "../Logo";
import { getGuestFeatures, showInterviewHeroLine, type GuestFeatureId } from "./guestFeatures";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950";

const ICONS: Record<GuestFeatureId, { color: string; paths: ReactNode }> = {
  topics: { color: "text-indigo-400", paths: <path d="M4 6h16M4 12h10M4 18h7" /> },
  linked: {
    color: "text-purple-400",
    paths: (
      <>
        <path d="M10 14a4 4 0 005.7 0l3-3a4 4 0 00-5.7-5.7l-1 1" />
        <path d="M14 10a4 4 0 00-5.7 0l-3 3a4 4 0 005.7 5.7l1-1" />
      </>
    ),
  },
  tasks: {
    color: "text-emerald-400",
    paths: (
      <>
        <rect x="4" y="4" width="16" height="16" rx="3" />
        <path d="M8.5 12l2.5 2.5 4.5-5" />
      </>
    ),
  },
  share: {
    color: "text-sky-400",
    paths: (
      <>
        <circle cx="9" cy="8" r="3" />
        <circle cx="17" cy="10" r="2.5" />
        <path d="M3 19c0-3 3-5 6-5s6 2 6 5M14 19c0-2 1.5-3.5 3.5-3.5S21 17 21 19" />
      </>
    ),
  },
  interviews: { color: "text-amber-400", paths: <path d="M4 5h16v11H8l-4 4z" /> },
  private: {
    color: "text-pink-400",
    paths: (
      <>
        <rect x="5" y="10" width="14" height="10" rx="2" />
        <path d="M8 10V7a4 4 0 018 0v3" />
      </>
    ),
  },
};

const SIDEBAR_TOPICS = ["Caching strategies", "Consistent hashing", "Message queues", "Rate limiting", "API design"];

function Preview() {
  return (
    <figure
      role="img"
      aria-label="Preview of the Topics page"
      className="w-full lg:flex-1 m-0 rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden shadow-2xl shadow-black/40"
    >
      <div className="h-9 flex items-center gap-1.5 px-3.5 border-b border-slate-800">
        <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
        <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
        <span className="w-2.5 h-2.5 rounded-full bg-slate-700" />
      </div>
      <div className="flex h-80">
        <div className="hidden sm:flex w-[170px] shrink-0 flex-col gap-1.5 border-r border-slate-800 px-2.5 py-3.5 text-[13px] text-slate-300">
          {SIDEBAR_TOPICS.map((t, i) => (
            <span
              key={t}
              className={i === 0 ? "px-2.5 py-1.5 rounded-lg bg-indigo-950 text-indigo-200 font-semibold" : "px-2.5 py-1.5"}
            >
              {t}
            </span>
          ))}
        </div>
        <div className="flex-1 min-w-0 flex flex-col gap-3 px-6 py-5">
          <span className="text-[22px] font-bold">Caching strategies</span>
          <span className="text-sm leading-[1.7] text-slate-300">
            Caches trade freshness for latency. Pick the pattern by who owns writes and how stale a read may be.
          </span>
          <span className="text-sm leading-[1.7] text-slate-300">Cache-aside · Write-through · Write-back</span>
          <div className="flex flex-wrap gap-1.5 mt-auto">
            <span className="text-xs px-2 py-1 rounded-full bg-cyan-900 text-cyan-100">Redis data types</span>
            <span className="text-xs px-2 py-1 rounded-full bg-indigo-950 text-indigo-200">CDN basics</span>
          </div>
        </div>
      </div>
    </figure>
  );
}

export default function GuestHome() {
  const flags = useFeatureFlags();
  const features = getGuestFeatures(flags);
  const interviewLine = showInterviewHeroLine(flags);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-50">
      <header>
        <nav
          aria-label="Main"
          className="h-[60px] flex items-center gap-6 px-4 sm:px-8 border-b border-slate-800"
        >
          <Link
            href="/"
            className={`inline-flex items-center min-h-11 rounded-lg ${FOCUS}`}
          >
            <Logo size={32} showWordmark className="gap-2.5" wordmarkClassName="text-xl font-bold tracking-tight text-slate-50" />
          </Link>
          <div className="ml-auto flex gap-2">
            <Link
              href="/login"
              className={`inline-flex items-center min-h-11 px-4 rounded-[10px] text-sm font-medium text-slate-200 hover:text-white ${FOCUS}`}
            >
              Sign in
            </Link>
            <Link
              href="/login"
              className={`inline-flex items-center min-h-11 px-4 rounded-[10px] text-sm font-semibold bg-slate-50 text-slate-900 hover:bg-white ${FOCUS}`}
            >
              Get started
            </Link>
          </div>
        </nav>
      </header>

      <main>
        <section
          aria-labelledby="hero-h"
          className="max-w-[1280px] mx-auto px-4 sm:px-8 pt-12 lg:pt-[72px] pb-14 flex flex-col lg:flex-row gap-10 lg:gap-14 items-center"
        >
          <div className="w-full lg:flex-1 flex flex-col gap-[22px]">
            <h1
              id="hero-h"
              className="text-4xl sm:text-5xl lg:text-6xl leading-[1.05] font-black tracking-tight text-slate-50"
            >
              Your notes,{" "}
              <span className="block text-indigo-300">organised and connected.</span>
            </h1>
            <p className="text-lg lg:text-[19px] leading-relaxed text-slate-300 max-w-[540px]">
              Write topics, link related ideas, track tasks and share with friends.
              {interviewLine && " Practise for interviews and see exactly what to revise next."}
            </p>
            <div className="flex flex-wrap gap-2.5">
              <Link
                href="/login"
                className={`inline-flex items-center min-h-11 h-12 px-[22px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[15px] font-semibold transition-colors ${FOCUS}`}
              >
                Get started — it&apos;s free
              </Link>
              <Link
                href="/login"
                className={`inline-flex items-center min-h-11 h-12 px-5 rounded-xl border border-slate-700 hover:border-slate-500 text-slate-200 text-[15px] font-medium transition-colors ${FOCUS}`}
              >
                Sign in
              </Link>
            </div>
          </div>
          <Preview />
        </section>

        <section
          aria-labelledby="feat-h"
          className="max-w-[1280px] mx-auto px-4 sm:px-8 pt-6 pb-14 flex flex-col gap-6"
        >
          <h2 id="feat-h" className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-50">
            Everything for learning in one place
          </h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 list-none p-0 m-0">
            {features.map((f) => (
              <li
                key={f.id}
                className="p-[22px] rounded-[14px] border border-slate-800 bg-slate-900 flex flex-col gap-2"
              >
                <svg
                  aria-hidden="true"
                  focusable="false"
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className={ICONS[f.id].color}
                >
                  {ICONS[f.id].paths}
                </svg>
                <h3 className="text-[17px] font-semibold text-slate-50">{f.title}</h3>
                <p className="text-sm leading-relaxed text-slate-400">{f.description}</p>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="cta-h" className="max-w-[1280px] mx-auto px-4 sm:px-8 pb-16">
          <div className="rounded-[20px] border border-indigo-900 bg-indigo-950 p-6 sm:p-10 flex flex-col sm:flex-row sm:items-center gap-6">
            <div className="flex-1">
              <h2 id="cta-h" className="text-[28px] font-extrabold text-slate-50">
                Ready to bring your notes together?
              </h2>
              <p className="mt-2 text-base text-indigo-200">Create a free account in under a minute.</p>
            </div>
            <Link
              href="/login"
              className={`inline-flex items-center justify-center min-h-11 h-12 px-[22px] rounded-xl bg-slate-50 text-slate-900 hover:bg-white text-[15px] font-bold ${FOCUS}`}
            >
              Get started
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800 px-4 sm:px-8 py-4 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[13px] text-slate-400">
        <Logo size={22} showWordmark className="gap-2.5" wordmarkClassName="text-[13px] text-slate-400" />
        <nav aria-label="Footer" className="ml-auto flex flex-wrap gap-2">
          <Link
            href="/login"
            className={`inline-flex items-center min-h-11 px-2 rounded-lg text-slate-400 hover:text-slate-200 ${FOCUS}`}
          >
            Sign in
          </Link>
          <Link
            href="/login"
            className={`inline-flex items-center min-h-11 px-2 rounded-lg text-slate-400 hover:text-slate-200 ${FOCUS}`}
          >
            Get started
          </Link>
        </nav>
      </footer>
    </div>
  );
}
