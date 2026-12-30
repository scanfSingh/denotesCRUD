import Link from "next/link";
import { MIN_ANSWERS_FOR_VERDICT } from "@/lib/interview/jobReadyVerdict";
import { formatCardDate } from "@/lib/reportCard/snapshot";
import type { PublicReportCard, SkillLevel } from "@/lib/reportCard/types";

const LEVEL_CLS: Record<SkillLevel, string> = {
  Expert: "bg-amber-400/15 text-amber-200 border-amber-400/40",
  Strong: "bg-sky-400/15 text-sky-200 border-sky-400/40",
  Good: "bg-slate-500/20 text-slate-200 border-slate-500/40",
};

function initials(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => Array.from(p)[0]?.toUpperCase() ?? "");
  return letters.join("") || "?";
}

function firstName(name: string): string {
  return name.split(/\s+/).filter(Boolean)[0] ?? name;
}

/** Presentational; receives only the public projection. */
export default function ReportCardView({ card, showTryLink = true }: { card: PublicReportCard; showTryLink?: boolean }) {
  const levels: SkillLevel[] = ["Expert", "Strong", "Good"];
  return (
    <article aria-labelledby="report-card-name" className="mx-auto flex w-full max-w-2xl flex-col gap-6 text-slate-100">
      <section className="flex flex-col gap-4 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <div className="flex items-center gap-4">
          <div
            aria-hidden="true"
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-emerald-900 text-lg font-bold text-emerald-200"
          >
            {initials(card.displayName)}
          </div>
          <div className="min-w-0">
            <h1 id="report-card-name" className="truncate text-2xl font-extrabold text-slate-50">
              {card.displayName}
            </h1>
            <p className="text-sm text-slate-300">
              {card.role}, ready for {card.difficulty} roles
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-4xl font-extrabold tabular-nums text-sky-300">
            {card.displayAverage}
            <span className="text-lg font-semibold text-slate-300"> / 10 interview score</span>
          </p>
          <p className="rounded-full border border-emerald-400/40 bg-emerald-400/10 px-3 py-1 text-sm font-semibold text-emerald-200">
            Job ready / Verified - {formatCardDate(card.verifiedAt)}
          </p>
        </div>
        {card.improving && <p className="text-sm text-emerald-200">Improved every round.</p>}
        {card.openToWork && (
          <p className="text-sm text-slate-200">
            Open to work{card.openToWorkNote ? ` - ${card.openToWorkNote}` : ""}
          </p>
        )}
        {card.linkedinUrl && (
          <div>
            <a
              href={card.linkedinUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="inline-flex min-h-11 items-center rounded-lg bg-sky-500 px-4 text-sm font-semibold text-white hover:bg-sky-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-300"
            >
              Contact {firstName(card.displayName)} on LinkedIn
            </a>
          </div>
        )}
      </section>

      {card.skills.length > 0 && (
        <section aria-labelledby="rc-skills" className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
          <h2 id="rc-skills" className="text-base font-semibold text-slate-50">
            Skills proven in interviews
          </h2>
          <ul className="flex flex-wrap gap-2">
            {card.skills.map((s) => (
              <li key={s.topic} className={`rounded-full border px-3 py-1 text-sm ${LEVEL_CLS[s.level]}`}>
                {s.topic} · {s.level}
              </li>
            ))}
          </ul>
          <p className="text-xs text-slate-300">
            Levels from interview answers on this topic: {levels.map((l) => `${l} ${l === "Expert" ? "9+" : l === "Strong" ? "8+" : "7+"}`).join(", ")}.
          </p>
        </section>
      )}

      <section aria-labelledby="rc-record" className="flex flex-col gap-3 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <h2 id="rc-record" className="text-base font-semibold text-slate-50">
          Interview record
        </h2>
        <p className="text-sm text-slate-300">
          {card.interviewsCount} mock {card.interviewsCount === 1 ? "interview" : "interviews"} completed, {card.questionsCount}{" "}
          {card.questionsCount === 1 ? "question" : "questions"} answered.
        </p>
        <ul className="flex flex-col gap-2">
          {card.scores.map((p, i) => (
            <li key={`${p.completedAt}-${i}`} className="flex items-center gap-3 text-sm">
              <span className="w-24 shrink-0 text-slate-300">{formatCardDate(p.completedAt)}</span>
              <span aria-hidden="true" className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                <span className="block h-full rounded-full bg-sky-400" style={{ width: `${Math.min(100, Math.max(0, p.score * 10))}%` }} />
              </span>
              <span className="w-12 shrink-0 text-right font-semibold tabular-nums text-slate-50">{p.score}/10</span>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="rc-how" className="flex flex-col gap-2 rounded-2xl border border-slate-800 bg-slate-900 p-5 sm:p-6">
        <h2 id="rc-how" className="text-base font-semibold text-slate-50">
          How this is scored
        </h2>
        <p className="text-sm text-slate-300">
          Each mock interview is scored out of 10 by AI on the candidate&apos;s answers. Job ready means an average of 8 or more across the
          last 5 completed interviews that count. Practice interviews don&apos;t count, and newer interviews need at least{" "}
          {MIN_ANSWERS_FOR_VERDICT} answers. Scores are generated by denotes and cannot be edited by the candidate.
        </p>
      </section>

      {showTryLink && (
        <p className="text-center text-sm">
          <Link href="/" className="font-medium text-sky-300 underline hover:text-sky-200">
            Preparing for interviews? Try denotes free
          </Link>
        </p>
      )}
    </article>
  );
}
