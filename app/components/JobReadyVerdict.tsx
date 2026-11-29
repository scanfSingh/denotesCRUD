"use client";

import { useId } from "react";
import type { TrendPoint } from "@/lib/interview/progress";
import {
  JOB_READY_THRESHOLD,
  JOB_READY_WINDOW,
  buildVerdictAriaLabel,
  computeJobReadyVerdict,
  formatVerdictSummary,
} from "@/lib/interview/jobReadyVerdict";

interface Props {
  status: "loading" | "ready" | "error";
  trend: TrendPoint[];
  onRetry?: () => void;
  headingLevel?: "h2" | "h3";
  id?: string;
}

// Dark-only: both host surfaces are dark. On a light surface these solid
// colours would need dark: pairs.
const BADGES = {
  ready: {
    label: "Job ready",
    cls: "bg-emerald-950 text-emerald-200 border border-emerald-400",
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M9 12.75L11.25 15 15 9.75M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />,
  },
  "not-ready": {
    label: "Not job ready yet",
    cls: "bg-amber-950 text-amber-200 border border-amber-400",
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 19.5l15-15m0 0H8.25m11.25 0v11.25" />,
  },
  insufficient: {
    label: "No verdict yet",
    cls: "bg-slate-800 text-slate-200 border border-slate-500",
    icon: <path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6l4 2m5-2a9 9 0 11-18 0 9 9 0 0118 0z" />,
  },
} as const;

const W = 280;
const H = 120;
const TOP = 16;
const PLOT_H = 90;
const SLOT = W / JOB_READY_WINDOW;
const BAR_W = 28;
const y = (v: number) => TOP + (1 - v / 10) * PLOT_H;

export default function JobReadyVerdict({ status, trend, onRetry, headingLevel = "h3", id }: Props) {
  const autoId = useId();
  const base = id ?? `verdict-${autoId}`;
  const titleId = `${base}-title`;
  const Heading = headingLevel;
  const heading = (
    <div className="flex flex-col gap-0.5">
      <Heading id={titleId} className="text-sm font-semibold text-white">
        Job ready check
      </Heading>
      <p className="text-xs text-slate-300">Average of your last {JOB_READY_WINDOW} interviews</p>
    </div>
  );

  if (status === "loading") {
    return (
      <div aria-busy="true" aria-labelledby={titleId} role="group" className="flex flex-col gap-3">
        {heading}
        <div data-testid="verdict-skeleton" className="space-y-3 animate-pulse motion-reduce:animate-none">
          <div className="h-7 w-40 rounded-full bg-slate-800" />
          <div className="h-28 rounded-lg bg-slate-800" />
        </div>
        <span className="sr-only">Loading your job ready check</span>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div role="group" aria-labelledby={titleId} className="flex flex-col gap-3">
        {heading}
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm text-red-300">
          <span>Couldn&apos;t load your job ready check.</span>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="min-h-11 rounded-lg border border-indigo-400 px-3 text-xs font-medium text-indigo-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
            >
              Retry
            </button>
          )}
        </div>
      </div>
    );
  }

  const v = computeJobReadyVerdict(trend);
  const badge = BADGES[v.status];
  const slots = Array.from({ length: JOB_READY_WINDOW }, (_, i) => v.lastFive[i] ?? null);
  const thresholdY = y(JOB_READY_THRESHOLD);

  return (
    <div role="group" aria-labelledby={titleId} data-testid="job-ready-verdict" data-status={v.status} className="flex flex-col gap-3">
      {heading}
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-sm font-semibold ${badge.cls}`}>
          <svg aria-hidden="true" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24">
            {badge.icon}
          </svg>
          {badge.label}
        </span>
        <p className="text-sm text-slate-200">{formatVerdictSummary(v)}</p>
      </div>

      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={buildVerdictAriaLabel(v)} className="w-full max-w-md">
        {slots.map((p, i) => {
          const x = i * SLOT + (SLOT - BAR_W) / 2;
          if (!p) {
            return (
              <rect
                key={`slot-${i}`}
                data-testid="verdict-placeholder"
                x={x}
                y={y(10)}
                width={BAR_W}
                height={PLOT_H}
                rx={3}
                fill="none"
                className="stroke-slate-500"
                strokeDasharray="3 3"
              />
            );
          }
          return (
            <g key={p.sessionId}>
              <rect
                data-testid="verdict-bar"
                x={x}
                y={y(p.score)}
                width={BAR_W}
                height={PLOT_H - (y(p.score) - TOP)}
                rx={3}
                className={p.score >= JOB_READY_THRESHOLD ? "fill-emerald-400" : "fill-amber-400"}
              />
              <text x={x + BAR_W / 2} y={y(p.score) - 3} textAnchor="middle" fontSize={10} className="fill-slate-100">
                {p.score}
              </text>
            </g>
          );
        })}
        <line x1={0} x2={W} y1={thresholdY} y2={thresholdY} strokeDasharray="4 3" strokeWidth={1} className="stroke-slate-200" />
        <text x={2} y={thresholdY - 3} fontSize={8} className="fill-slate-200">
          {JOB_READY_THRESHOLD} to be job ready
        </text>
        {v.status !== "insufficient" && v.average !== null && (
          <g>
            <line
              data-testid="verdict-average-line"
              x1={0}
              x2={W}
              y1={y(v.average)}
              y2={y(v.average)}
              strokeWidth={1.5}
              className="stroke-indigo-300"
            />
            <text x={W - 2} y={y(v.average) + 10} textAnchor="end" fontSize={8} className="fill-indigo-200">
              Avg {v.displayAverage}
            </text>
          </g>
        )}
      </svg>

      <table className="sr-only">
        <caption>Last {JOB_READY_WINDOW} interview scores</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Role</th>
            <th scope="col">Score</th>
          </tr>
        </thead>
        <tbody>
          {v.lastFive.map((p) => (
            <tr key={p.sessionId}>
              <td>{new Date(p.completedAt).toLocaleDateString()}</td>
              <td>{p.role}</td>
              <td>{p.score}/10</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
