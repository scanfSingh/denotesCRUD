"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { useFeatureFlags } from "../FeatureFlagsProvider";
import Logo from "../Logo";
import { ExampleFigure, JobReadyChartExample, Preview } from "./GuestFigures";
import LinkedInLink from "../LinkedInLink";
import PrivacyLink from "../PrivacyLink";
import {
  getGuestExamples,
  getGuestFaq,
  getGuestFeatures,
  getGuestHero,
  getGuestSteps,
  type GuestFeatureId,
} from "./guestFeatures";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950";

const NAV_LINK = `hidden md:inline-flex items-center min-h-11 px-3 rounded-lg text-sm font-medium text-slate-300 hover:text-white ${FOCUS}`;

const ICONS: Record<GuestFeatureId, { color: string; paths: ReactNode }> = {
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

const STEP_COLS: Record<number, string> = {
  2: "lg:grid-cols-2",
  3: "lg:grid-cols-3",
  4: "lg:grid-cols-4",
  5: "lg:grid-cols-5",
};

const SIGN_UP = "/login?mode=signup";

const PRIMARY_CTA = `inline-flex items-center min-h-11 h-12 px-[22px] rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-[15px] font-semibold transition-colors ${FOCUS}`;

export default function GuestHome() {
  const flags = useFeatureFlags();
  const hero = getGuestHero(flags);
  const steps = getGuestSteps(flags);
  const examples = getGuestExamples(flags);
  const faq = getGuestFaq(flags);
  const also = getGuestFeatures(flags);
  const jobReady = hero.variant === "job-ready";

  const hasSteps = steps.length > 0;
  const hasExamples = examples.length > 0;
  const hasFaq = faq.length > 0;
  const hasMockInterview = Boolean(flags.interview?.enabled);

  return (
    <div data-guest-home className="min-h-screen bg-slate-950 text-slate-50">
      <header>
        <nav aria-label="Main" className="min-h-16 flex items-center gap-2 px-4 sm:px-8 border-b border-slate-800">
          <Link href="/" className={`inline-flex items-center min-h-11 rounded-lg mr-4 ${FOCUS}`}>
            <Logo size={32} showWordmark className="gap-2.5" wordmarkClassName="text-xl font-bold tracking-tight text-slate-50" />
          </Link>
          <div className="hidden md:flex gap-1">
            {hasSteps && (
              <a href="#how-it-works" className={NAV_LINK}>
                How it works
              </a>
            )}
            {hasExamples && (
              <a href="#examples" className={NAV_LINK}>
                What you&apos;ll see
              </a>
            )}
            {hasFaq && (
              <a href="#faq" className={NAV_LINK}>
                FAQ
              </a>
            )}
            {hasMockInterview && (
              <Link href="/mock-interview" className={NAV_LINK}>
                Mock interviews
              </Link>
            )}
          </div>
          <div className="ml-auto flex gap-2">
            <Link
              href="/login"
              className={`inline-flex items-center min-h-11 px-4 rounded-[10px] text-sm font-medium text-slate-200 hover:text-white ${FOCUS}`}
            >
              Sign in
            </Link>
            <Link
              href={SIGN_UP}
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
            <span className="self-start rounded-full border border-indigo-800 bg-indigo-950 px-3 py-1.5 text-[13px] font-semibold text-indigo-200">
              {hero.badge}
            </span>
            <h1
              id="hero-h"
              className="text-4xl sm:text-5xl lg:text-6xl leading-[1.05] font-black tracking-tight text-slate-50"
            >
              {hero.line1} <span className="block text-indigo-300">{hero.accent}</span>
            </h1>
            <p className="text-lg lg:text-[19px] leading-relaxed text-slate-300 max-w-[560px]">{hero.subcopy}</p>
            <div className="flex flex-wrap gap-2.5">
              <Link href={SIGN_UP} className={PRIMARY_CTA}>
                Get started — it&apos;s free
              </Link>
              {hasSteps && (
                <a
                  href="#how-it-works"
                  className={`inline-flex items-center gap-2 min-h-11 h-12 px-5 rounded-xl border border-slate-700 hover:border-slate-500 text-slate-200 text-[15px] font-medium transition-colors ${FOCUS}`}
                >
                  See how it works
                  <svg
                    aria-hidden="true"
                    focusable="false"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                  >
                    <path d="M12 5v14M6 13l6 6 6-6" />
                  </svg>
                </a>
              )}
            </div>
          </div>
          {hero.figure === "chart" && <JobReadyChartExample />}
          {hero.figure === "preview" && <Preview />}
        </section>

        {hasSteps && (
          <section
            id="how-it-works"
            aria-labelledby="how-h"
            className="max-w-[1280px] mx-auto px-4 sm:px-8 pt-8 pb-[72px] flex flex-col gap-7"
          >
            <div>
              <p className="m-0 text-[13px] font-bold uppercase tracking-[0.08em] text-indigo-300">How it works</p>
              <h2 id="how-h" className="mt-2 text-[28px] sm:text-[34px] font-extrabold tracking-tight text-slate-50">
                {jobReady ? `From sign-up to job ready in ${steps.length} steps` : `Get started in ${steps.length} steps`}
              </h2>
            </div>
            <ol
              className={`m-0 p-0 list-none flex flex-col gap-2 lg:gap-3.5 lg:grid ${STEP_COLS[steps.length] ?? "lg:grid-cols-5"}`}
            >
              {steps.map((s, i) => {
                const last = s.id === "verdict";
                return (
                  <li
                    key={s.id}
                    className={`flex gap-3 lg:flex-col lg:gap-2.5 rounded-2xl border p-3 lg:px-[18px] lg:py-[22px] ${
                      last ? "border-indigo-800 bg-indigo-950" : "border-slate-800 bg-slate-900"
                    }`}
                  >
                    <span
                      className={`shrink-0 w-7 h-7 lg:w-9 lg:h-9 rounded-full flex items-center justify-center text-[13px] lg:text-base font-extrabold ${
                        last ? "bg-slate-50 text-indigo-950" : "bg-indigo-600 text-white"
                      }`}
                    >
                      {i + 1}
                    </span>
                    <div className="flex flex-col gap-1 lg:gap-2.5 min-w-0">
                      <h3 className="m-0 text-base lg:text-[17px] font-semibold text-slate-50">{s.title}</h3>
                      <p className={`m-0 text-sm leading-[1.55] ${last ? "text-indigo-200" : "text-slate-300"}`}>
                        {s.description}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
            <Link href={SIGN_UP} className={`self-start ${PRIMARY_CTA}`}>
              Start with step 1
            </Link>
          </section>
        )}

        {hasMockInterview && (
          <section aria-labelledby="mock-h" className="max-w-[1280px] mx-auto px-4 sm:px-8 pb-[72px]">
            <div className="rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-8 flex flex-col gap-3">
              <h2 id="mock-h" className="m-0 text-[26px] sm:text-[30px] font-extrabold tracking-tight text-slate-50">
                AI mock interview practice
              </h2>
              <p className="m-0 text-base text-slate-300">
                Practise with questions based on your resume and get feedback after each interview.
              </p>
              <Link
                href="/mock-interview"
                className={`self-start inline-flex items-center min-h-11 h-12 px-5 rounded-xl border border-slate-700 hover:border-slate-500 text-slate-200 text-[15px] font-medium transition-colors ${FOCUS}`}
              >
                Explore mock interviews
              </Link>
            </div>
          </section>
        )}

        {hasExamples && (
          <section
            id="examples"
            aria-labelledby="examples-h"
            className="max-w-[1280px] mx-auto px-4 sm:px-8 pb-[72px] flex flex-col gap-6"
          >
            <h2 id="examples-h" className="m-0 text-[26px] sm:text-[30px] font-extrabold tracking-tight text-slate-50">
              What you&apos;ll see
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {examples.map((e) => (
                <ExampleFigure key={e.id} example={e} />
              ))}
            </div>
          </section>
        )}

        <section
          aria-labelledby="also-h"
          className="max-w-[1280px] mx-auto px-4 sm:px-8 pb-[72px] flex flex-col gap-[18px]"
        >
          <h2 id="also-h" className="m-0 text-[22px] font-bold text-slate-50">
            Also in denotes
          </h2>
          <ul className="m-0 p-0 list-none flex flex-wrap gap-3">
            {also.map((f) => (
              <li
                key={f.id}
                className="flex items-start gap-3 rounded-xl border border-slate-800 p-4 text-sm leading-normal text-slate-300 flex-1 basis-[200px]"
              >
                <svg
                  aria-hidden="true"
                  focusable="false"
                  width="22"
                  height="22"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  className={`shrink-0 ${ICONS[f.id].color}`}
                >
                  {ICONS[f.id].paths}
                </svg>
                <span>
                  <strong className="text-slate-50">{f.title}</strong> {f.description}
                </span>
              </li>
            ))}
          </ul>
        </section>

        {hasFaq && (
          <section
            id="faq"
            aria-labelledby="faq-h"
            className="max-w-[900px] mx-auto px-4 sm:px-8 pb-[72px] flex flex-col gap-3"
          >
            <h2 id="faq-h" className="m-0 mb-2 text-[26px] sm:text-[30px] font-extrabold tracking-tight text-slate-50">
              Questions
            </h2>
            {faq.map((item) => (
              <details key={item.id} className="group rounded-xl border border-slate-800 bg-slate-900 px-5">
                <summary
                  className={`flex items-center justify-between gap-3 min-h-11 py-2 cursor-pointer list-none text-base font-semibold text-slate-50 rounded-lg ${FOCUS}`}
                >
                  {item.question}
                  <svg
                    aria-hidden="true"
                    focusable="false"
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    className="shrink-0 text-slate-400 transition-transform group-open:rotate-180"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </summary>
                <p className="m-0 pb-4 text-[15px] leading-relaxed text-slate-300">{item.answer}</p>
              </details>
            ))}
          </section>
        )}

        <section aria-labelledby="cta-h" className="max-w-[1280px] mx-auto px-4 sm:px-8 pb-16">
          <div className="rounded-[20px] border border-indigo-900 bg-indigo-950 p-6 sm:p-10 flex flex-col sm:flex-row sm:items-center gap-6">
            <div className="flex-1">
              <h2 id="cta-h" className="m-0 text-[28px] font-extrabold text-slate-50">
                {jobReady ? "Ready for your first mock interview?" : "Ready to get started?"}
              </h2>
              <p className="mt-2 mb-0 text-base text-indigo-200">
                {jobReady
                  ? "Create a free account, upload your CV and start practising today."
                  : "Create a free account in under a minute."}
              </p>
            </div>
            <Link
              href={SIGN_UP}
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
          {hasMockInterview && (
            <Link
              href="/mock-interview"
              className={`inline-flex items-center min-h-11 px-2 rounded-lg text-slate-400 hover:text-slate-200 ${FOCUS}`}
            >
              Mock interview practice
            </Link>
          )}
          <Link
            href="/login"
            className={`inline-flex items-center min-h-11 px-2 rounded-lg text-slate-400 hover:text-slate-200 ${FOCUS}`}
          >
            Sign in
          </Link>
          <Link
            href={SIGN_UP}
            className={`inline-flex items-center min-h-11 px-2 rounded-lg text-slate-400 hover:text-slate-200 ${FOCUS}`}
          >
            Get started
          </Link>
          <LinkedInLink
            className={`inline-flex items-center min-h-11 px-2 rounded-lg text-slate-400 hover:text-slate-200 ${FOCUS}`}
          />
          <PrivacyLink
            variant="footer"
            className={`inline-flex items-center min-h-11 px-2 rounded-lg text-slate-400 hover:text-slate-200 ${FOCUS}`}
          />
        </nav>
      </footer>
    </div>
  );
}
