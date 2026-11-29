"use client";

import Link from "next/link";
import { useFeatureFlags } from "../FeatureFlagsProvider";
import { interviewAverage, sharedSummary, taskSummary } from "@/lib/home/summary";
import { buildTopicsHref } from "@/lib/topics/mode";
import type { SharedTopic, Subject, Task, Topic } from "@/app/actions";
import type { SourceStatus } from "./useHomeData";

interface Src<T> {
  status: SourceStatus;
  data: T;
}

interface Props {
  topics: Src<Topic[]>;
  subjects: Src<Subject[]>;
  tasks: Src<Task[]>;
  shared: Src<SharedTopic[]>;
  interview: Src<{ score: number }[]>;
}

const tile =
  "flex flex-col gap-1.5 min-w-[160px] sm:min-w-0 snap-start shrink-0 sm:shrink p-3 sm:p-[18px] rounded-xl sm:rounded-[14px] border border-slate-800 bg-slate-900 text-slate-50 transition-colors hover:border-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 focus-visible:ring-offset-2 focus-visible:ring-offset-slate-950";
const labelCls = "text-xs sm:text-[13px] text-slate-400";
const valueCls = "text-[22px] sm:text-[28px] leading-tight font-bold tabular-nums text-slate-50";
const captionCls = "text-xs text-slate-400";

interface TileProps {
  href: string;
  label: string;
  status: SourceStatus;
  value: string;
  unit?: string;
  caption: string | null;
}

function Tile({ href, label, status, value, unit, caption }: TileProps) {
  if (status === "loading" || status === "idle") {
    return (
      <Link href={href} aria-label={`${label}: loading`} aria-busy="true" data-testid="tile-skeleton" className={tile}>
        <span className={labelCls}>{label}</span>
        <span className="h-8 w-14 rounded bg-white/[0.06] animate-pulse motion-reduce:animate-none" />
        <span className="h-3 w-20 rounded bg-white/[0.06] animate-pulse motion-reduce:animate-none" />
      </Link>
    );
  }
  if (status === "error") {
    return (
      <Link href={href} aria-label={`${label}: couldn't load`} className={tile}>
        <span className={labelCls}>{label}</span>
        <span className={valueCls}>-</span>
        <span className={captionCls}>Couldn&apos;t load</span>
      </Link>
    );
  }
  return (
    <Link href={href} aria-label={`${label}: ${value}${unit ?? ""}${caption ? `, ${caption}` : ""}`} className={tile}>
      <span className={labelCls}>{label}</span>
      <span className={valueCls}>
        {value}
        {unit && <span className="text-[15px] font-medium text-slate-400">{unit}</span>}
      </span>
      {caption && <span className={captionCls}>{caption}</span>}
    </Link>
  );
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export default function StatTiles({ topics, subjects, tasks, shared, interview }: Props) {
  const flags = useFeatureFlags();
  const showTopics = Boolean(flags.topics?.enabled);
  const showTasks = Boolean(flags.notes?.tasks);
  const showShared = Boolean(flags.social?.sharedTopics);
  const showInterview = Boolean(flags.interview?.enabled && flags.interview?.progressTracking);
  if (!showTopics && !showTasks && !showShared && !showInterview) return null;

  const t = taskSummary(tasks.data);
  const s = sharedSummary(shared.data);
  const iv = interviewAverage(interview.data);

  return (
    <section
      aria-label="Summary"
      className="flex gap-2 overflow-x-auto snap-x pb-1 sm:pb-0 sm:grid sm:grid-flow-col sm:auto-cols-fr sm:gap-4 sm:overflow-visible"
    >
      {showTopics && (
        <Tile
          href="/topics"
          label="Topics"
          status={topics.status}
          value={String(topics.data.length)}
          caption={subjects.status === "ready" ? plural(subjects.data.length, "subject", "subjects") : null}
        />
      )}
      {showTasks && (
        <Tile
          href="/crud"
          label="Open tasks"
          status={tasks.status}
          value={String(t.open)}
          caption={`${t.done} done`}
        />
      )}
      {showShared && (
        <Tile
          href={buildTopicsHref({ mode: "view", shared: true })}
          label="Shared with you"
          status={shared.status}
          value={String(s.topicCount)}
          caption={`from ${plural(s.peopleCount, "person", "people")}`}
        />
      )}
      {showInterview && (
        <Tile
          href="/mock-interview?tab=progress"
          label="Interview average"
          status={interview.status}
          value={iv.average === null ? "-" : iv.average.toFixed(1)}
          unit={iv.average === null ? undefined : " / 10"}
          caption={iv.average === null ? "No interviews yet" : plural(iv.count, "interview", "interviews")}
        />
      )}
    </section>
  );
}
