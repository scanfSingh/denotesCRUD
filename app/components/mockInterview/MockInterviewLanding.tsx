import Link from "next/link";
import type { FeatureFlags } from "@/lib/featureFlags";
import Logo from "../Logo";
import { getLandingContent, type LandingItem } from "./landingContent";
import type { CvRemovalWay } from "@/lib/privacy/cvRemoval";
import LinkedInLink from "../LinkedInLink";
import PrivacyLink from "../PrivacyLink";

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950";
const NAV_LINK = `hidden md:inline-flex items-center min-h-11 px-3 rounded-lg text-sm font-medium text-slate-300 hover:text-white ${FOCUS}`;
const TEXT_LINK = `inline-flex items-center min-h-11 px-2 rounded-lg text-slate-400 hover:text-slate-200 ${FOCUS}`;
const BUTTON = `inline-flex items-center min-h-11 h-12 px-[22px] rounded-xl text-[15px] font-semibold transition-colors ${FOCUS}`;
const LIGHT_BUTTON = `inline-flex items-center min-h-11 px-4 rounded-[10px] text-sm font-semibold bg-slate-50 text-slate-900 hover:bg-white ${FOCUS}`;
const SECTION = "max-w-[1080px] mx-auto px-4 sm:px-6 py-9";
const H2 = "m-0 mb-5 text-[26px] sm:text-[30px] font-extrabold tracking-tight text-slate-50";
const CARD = "rounded-2xl border border-slate-800 bg-slate-900 p-5";
const GRID = "m-0 p-0 list-none grid gap-3.5 grid-cols-[repeat(auto-fit,minmax(220px,1fr))]";

function Cards({ items, numbered = false }: { items: LandingItem[]; numbered?: boolean }) {
  const List = numbered ? "ol" : "ul";
  return (
    <List className={GRID}>
      {items.map((item, i) => (
        <li key={item.title} className={CARD}>
          {numbered && (
            <span
              aria-hidden="true"
              className="mb-2.5 flex w-8 h-8 rounded-full items-center justify-center bg-indigo-600 text-white font-extrabold"
            >
              {i + 1}
            </span>
          )}
          <h3 className="m-0 mb-1.5 text-[17px] font-semibold text-slate-50">{item.title}</h3>
          <p className="m-0 text-sm leading-[1.55] text-slate-300">{item.description}</p>
        </li>
      ))}
    </List>
  );
}

// Both return to the interview page after sign-in (RETURN_PARAM in lib/security/returnPath.ts).
const SIGN_UP = "/login?mode=signup&next=%2Fmock-interview";
const SIGN_IN = "/login?next=%2Fmock-interview";

/** Public, signed-out view of /mock-interview. A server component: no hooks, no client data. */
export default function MockInterviewLanding({
  flags,
  removalWay = null,
}: {
  flags: FeatureFlags;
  removalWay?: CvRemovalWay;
}) {
  const { steps, rounds, setupNote, feedbackHeading, feedback, faq } = getLandingContent(flags, removalWay);

  return (
    <div data-guest-home className="min-h-screen bg-slate-950 text-slate-50">
      <header>
        <nav aria-label="Main" className="min-h-16 flex flex-wrap items-center gap-2 px-4 sm:px-8 border-b border-slate-800">
          <Link href="/" className={`inline-flex items-center min-h-11 rounded-lg mr-4 ${FOCUS}`}>
            <Logo size={32} showWordmark className="gap-2.5" wordmarkClassName="text-xl font-bold tracking-tight text-slate-50" />
          </Link>
          <a href="#how-it-works" className={NAV_LINK}>
            How it works
          </a>
          <a href="#faq" className={NAV_LINK}>
            FAQ
          </a>
          <div className="ml-auto flex gap-2">
            <Link
              href={SIGN_IN}
              className={`inline-flex items-center min-h-11 px-4 rounded-[10px] text-sm font-medium text-slate-200 hover:text-white ${FOCUS}`}
            >
              Sign in
            </Link>
            <Link href={SIGN_UP} className={LIGHT_BUTTON}>
              Start practising
            </Link>
          </div>
        </nav>
      </header>

      <main>
        <section aria-labelledby="hero-h" className={`${SECTION} pt-12`}>
          <span className="inline-block rounded-full border border-indigo-800 bg-indigo-950 px-3 py-1.5 text-[13px] font-semibold text-indigo-200">
            AI interviewer, tailored to your resume
          </span>
          <h1 id="hero-h" className="my-4 text-4xl sm:text-5xl lg:text-[56px] leading-[1.07] font-black tracking-tight text-slate-50">
            Free AI mock interview practice online
          </h1>
          <p className="mb-5 text-lg lg:text-[19px] leading-relaxed text-slate-300 max-w-[640px]">
            Upload your resume, choose the role and skills, and answer real interview questions from an AI interviewer. Get a
            score and clear feedback when you finish.
          </p>
          <div className="flex flex-wrap gap-2.5">
            <Link href={SIGN_UP} className={`${BUTTON} bg-indigo-600 hover:bg-indigo-500 text-white`}>
              Start a free mock interview
            </Link>
            <a href="#how-it-works" className={`${BUTTON} border border-slate-700 hover:border-slate-500 text-slate-200`}>
              See how it works
            </a>
          </div>
        </section>

        <section id="how-it-works" aria-labelledby="how-h" className={SECTION}>
          <h2 id="how-h" className={H2}>
            How the mock interview works
          </h2>
          <Cards items={steps} numbered />
        </section>

        <section aria-labelledby="setup-h" className={SECTION}>
          <h2 id="setup-h" className={H2}>
            {rounds.length > 0 ? "Interview rounds you can practise" : "Choose your difficulty and length"}
          </h2>
          {rounds.length > 0 && <Cards items={rounds} />}
          <p className={`mb-0 text-slate-300 ${rounds.length > 0 ? "mt-3.5" : "mt-0"}`}>{setupNote}</p>
        </section>

        {feedback.length > 0 && (
          <section aria-labelledby="feedback-h" className={SECTION}>
            <h2 id="feedback-h" className={H2}>
              {feedbackHeading}
            </h2>
            <Cards items={feedback} />
          </section>
        )}

        <section id="faq" aria-labelledby="faq-h" className={SECTION}>
          <h2 id="faq-h" className={H2}>
            Mock interview questions
          </h2>
          <div className="flex flex-col gap-2.5">
            {faq.map((item, i) => (
              <details key={item.question} open={i === 0} className="rounded-xl border border-slate-800 bg-slate-900 px-5">
                <summary className={`min-h-11 py-3 cursor-pointer font-semibold text-slate-50 rounded-lg ${FOCUS}`}>
                  {item.question}
                </summary>
                <p className="m-0 pb-4 text-[15px] leading-relaxed text-slate-300">{item.answer}</p>
              </details>
            ))}
          </div>
        </section>

        <section aria-labelledby="cta-h" className={`${SECTION} pb-16`}>
          <div className="rounded-[20px] border border-indigo-900 bg-indigo-950 p-6 sm:p-8">
            <h2 id="cta-h" className={H2}>
              Ready to practise?
            </h2>
            <p className="mt-0 mb-4 text-indigo-200">Create a free account and start your first mock interview.</p>
            <Link href={SIGN_UP} className={LIGHT_BUTTON}>
              Start practising
            </Link>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800 px-4 sm:px-8 py-4 flex flex-wrap items-center gap-x-2.5 gap-y-2 text-[13px] text-slate-400">
        <Logo size={22} showWordmark className="gap-2.5" wordmarkClassName="text-[13px] text-slate-400" />
        <nav aria-label="Footer" className="ml-auto flex flex-wrap gap-2">
          <Link href="/" className={TEXT_LINK}>
            Home
          </Link>
          <Link href={SIGN_IN} className={TEXT_LINK}>
            Sign in
          </Link>
          <LinkedInLink className={TEXT_LINK} />
          <PrivacyLink variant="footer" className={TEXT_LINK} />
        </nav>
      </footer>
    </div>
  );
}
