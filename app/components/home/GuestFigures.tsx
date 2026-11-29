import type { ReactNode } from "react";
import { JOB_READY_THRESHOLD, JOB_READY_WINDOW } from "@/lib/interview/jobReadyVerdict";
import {
  NOT_READY_SAMPLE_SCORES,
  READY_SAMPLE_SCORES,
  notReadySummary,
  sampleAverage,
} from "./guestExamples";
import type { GuestExample } from "./guestFeatures";

const SIDEBAR_TOPICS = ["Caching strategies", "Consistent hashing", "Message queues", "Rate limiting", "API design"];
const BAR_SHADES = ["bg-indigo-500", "bg-indigo-500", "bg-indigo-400", "bg-indigo-400", "bg-indigo-300"];

function Icon({ children, size = 14, stroke = 3 }: { children: ReactNode; size?: number; stroke?: number }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={stroke}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {children}
    </svg>
  );
}

function Bars({ scores, tall }: { scores: number[]; tall: boolean }) {
  return (
    <div
      className={`relative flex items-end border-b border-slate-700 ${tall ? "h-[170px] gap-[18px] px-2" : "h-20 gap-2.5"}`}
    >
      <div
        className="absolute left-0 right-0 border-t-2 border-dashed border-amber-400"
        style={{ bottom: `${JOB_READY_THRESHOLD * 10}%` }}
      />
      {tall && (
        <span
          className="absolute right-0 text-[11px] text-amber-200"
          style={{ bottom: `calc(${JOB_READY_THRESHOLD * 10}% + 4px)` }}
        >
          {JOB_READY_THRESHOLD} to be job ready
        </span>
      )}
      {scores.map((s, i) => (
        <div
          key={i}
          className={`flex-1 rounded-t-md ${BAR_SHADES[i % BAR_SHADES.length]}`}
          style={{ height: `${s * 10}%` }}
        />
      ))}
    </div>
  );
}

/** Hero figure: example "Job ready" result. Static sample data, no interactive children. */
export function JobReadyChartExample() {
  const avg = sampleAverage(READY_SAMPLE_SCORES).toFixed(1);
  const list = READY_SAMPLE_SCORES.join(", ");
  return (
    <figure
      role="img"
      aria-label={`Example job-ready result: last ${JOB_READY_WINDOW} interview scores ${list}, average ${avg}, job ready`}
      className="w-full lg:flex-1 m-0 rounded-[18px] border border-slate-800 bg-slate-900 p-6 flex flex-col gap-[18px]"
    >
      <div className="flex items-center gap-2.5">
        <span className="text-[15px] font-semibold text-slate-50">Are you job ready?</span>
        <span className="ml-auto text-[11px] font-semibold uppercase tracking-wider text-slate-400">Example</span>
        <span className="inline-flex items-center gap-1.5 rounded-full bg-green-400 px-2.5 py-1.5 text-[13px] font-bold text-green-950">
          <Icon>
            <path d="M5 12l5 5 9-10" />
          </Icon>
          Job ready
        </span>
      </div>
      <Bars scores={READY_SAMPLE_SCORES} tall />
      <p className="m-0 text-sm text-slate-300">
        Average of your last {JOB_READY_WINDOW} interviews: <strong className="text-slate-50">{avg}</strong> / 10
      </p>
    </figure>
  );
}

/** Hero figure for the study variant. */
export function Preview() {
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

const LABEL = "text-xs font-semibold uppercase tracking-wider text-slate-400";

function ExampleBody({ id }: { id: GuestExample["id"] }) {
  if (id === "cv-topics") {
    return (
      <>
        <span className={LABEL}>From my CV · 9 topics</span>
        <span className="rounded-[9px] bg-indigo-950 px-3 py-[9px] text-sm text-indigo-100">React and Next.js</span>
        <span className="rounded-[9px] bg-slate-800 px-3 py-[9px] text-sm text-slate-200">PostgreSQL indexing</span>
        <span className="rounded-[9px] bg-slate-800 px-3 py-[9px] text-sm text-slate-200">Payments service project</span>
      </>
    );
  }
  if (id === "feedback") {
    return (
      <>
        <span className={LABEL}>Interview feedback</span>
        <span className="text-sm font-semibold text-slate-50">Mock interview · 6.5 / 10</span>
        <span className="text-sm leading-normal text-slate-300">Explain when a composite index helps and when it doesn&apos;t.</span>
        <span className="text-sm leading-normal text-amber-200">Tip: mention column order and selectivity.</span>
      </>
    );
  }
  return (
    <>
      <span className="inline-flex self-start items-center gap-1.5 rounded-full bg-amber-400 px-[9px] py-[5px] text-xs font-bold text-stone-900">
        <Icon size={12}>
          <path d="M12 7v6M12 17h.01" />
        </Icon>
        Not job ready yet
      </span>
      <Bars scores={NOT_READY_SAMPLE_SCORES} tall={false} />
      <span className="text-[13px] text-slate-300">{notReadySummary()}</span>
    </>
  );
}

/**
 * One "What you'll see" example. The role="img" box holds the sample; the visible
 * caption sits outside it so it stays readable by assistive tech.
 */
export function ExampleFigure({ example }: { example: GuestExample }) {
  return (
    <figure className="m-0 rounded-2xl border border-slate-800 bg-slate-900 overflow-hidden flex flex-col">
      <div role="img" aria-label={example.label} className="p-[18px] flex flex-col gap-2 min-h-[190px]">
        <ExampleBody id={example.id} />
      </div>
      <figcaption className="border-t border-slate-800 px-[18px] py-3.5 text-[15px] font-semibold text-slate-50">
        <span className="mr-2 rounded bg-slate-800 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
          Example
        </span>
        {example.caption}
      </figcaption>
    </figure>
  );
}
