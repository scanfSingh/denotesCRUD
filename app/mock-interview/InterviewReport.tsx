"use client";

import { useEffect, useRef, type ReactNode } from "react";
import ReportLink from "../components/ReportLink";
import type { InterviewDetail } from "../interview-actions";
import { verdictNote } from "@/lib/interview/messages";
import { formatRoundModeLabel } from "@/lib/interview/rounds";
import Transcript from "./Transcript";

export interface Feedback {
  summary: string;
  strengths: string[];
  improvements: string[];
  score: number;
}

/** Goes directly under the score of an interview left out of "Job ready". */
function NotCountedNote({ text }: { text: string | null }) {
  return text && <p className="mb-4 text-xs text-slate-300">{text}</p>;
}

const showsBest = (detail: InterviewDetail, roundsOn: boolean) => roundsOn && detail.mode === "practice";

function FeedbackBody({ feedback }: { feedback: Feedback }) {
  return (
    <>
      <p className="text-sm text-slate-200 leading-relaxed mb-6">{feedback.summary}</p>

      {feedback.strengths.length > 0 && (
        <div className="mb-5">
          <p className="text-xs font-medium text-emerald-400 uppercase tracking-wider mb-2">Strengths</p>
          <ul className="space-y-1.5">
            {feedback.strengths.map((s, i) => (
              <li key={i} className="text-sm text-slate-300 flex gap-2">
                <span className="text-emerald-400">+</span>
                {s}
              </li>
            ))}
          </ul>
        </div>
      )}

      {feedback.improvements.length > 0 && (
        <div className="mb-6">
          <p className="text-xs font-medium text-amber-400 uppercase tracking-wider mb-2">Room to improve</p>
          <ul className="space-y-1.5">
            {feedback.improvements.map((s, i) => (
              <li key={i} className="text-sm text-slate-300 flex gap-2">
                <span className="text-amber-400">-</span>
                {s}
              </li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

/** The report of the interview that has just finished. Takes focus when it opens. */
export function FeedbackView({
  feedback,
  detail,
  roundsOn,
  verdictOn,
  timeUp,
  sessionId,
  children,
}: {
  feedback: Feedback & { excluded: boolean };
  /** The answers with their scores; missing from an older server. */
  detail?: InterviewDetail;
  roundsOn: boolean;
  /** "Job ready" is shown in the app. */
  verdictOn: boolean;
  timeUp: boolean;
  sessionId: string | null;
  /** What to do next. */
  children: ReactNode;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="rounded-2xl border border-purple-500/20 bg-gradient-to-br from-purple-500/[0.08] via-white/[0.03] to-transparent p-6">
      {timeUp && (
        <div role="status" className="mb-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm font-medium text-amber-200">
          Time&apos;s up
        </div>
      )}
      <div className="flex items-center justify-between mb-4">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="rounded text-xs font-medium text-slate-400 uppercase tracking-wider focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
        >
          Interview feedback
        </h2>
        <span className="text-2xl font-bold text-purple-300 tabular-nums">{feedback.score}/10</span>
      </div>
      <NotCountedNote
        text={verdictNote(
          { ...(feedback.excluded ? { excludedFromVerdict: true } : {}), tooFewAnswers: detail?.tooFewAnswers },
          verdictOn
        )}
      />
      <FeedbackBody feedback={feedback} />
      {sessionId && (
        <div className="mb-3">
          <ReportLink href={`/reports/interview/${sessionId}`} />
        </div>
      )}
      {children}
      {detail?.scores && (
        <div className="mt-6 border-t border-white/[0.08] pt-6">
          <h3 className="mb-3 text-xs font-medium uppercase tracking-wider text-slate-400">Transcript</h3>
          <Transcript turns={detail.turns} scores={detail.scores} showBest={showsBest(detail, roundsOn)} />
        </div>
      )}
    </div>
  );
}

/** A past interview's report. Takes focus when it opens. */
export function InterviewDetailView({
  detail,
  roundsOn,
  verdictOn,
  onBack,
}: {
  detail: InterviewDetail;
  roundsOn: boolean;
  /** "Job ready" is shown in the app. */
  verdictOn: boolean;
  onBack: () => void;
}) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <div className="rounded-2xl border border-purple-500/20 bg-gradient-to-br from-purple-500/[0.08] via-white/[0.03] to-transparent p-6">
      <button
        type="button"
        onClick={onBack}
        className="mb-4 rounded text-xs font-medium text-purple-300 hover:text-purple-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
      >
        Back
      </button>
      <div className="flex items-start justify-between mb-4 gap-3">
        <div>
          <h2
              ref={headingRef}
              tabIndex={-1}
              className="break-words rounded text-sm font-semibold text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
            >
              {detail.role}
            </h2>
          <p className="text-xs text-slate-500 capitalize">
            {roundsOn && <>{formatRoundModeLabel(detail.round, detail.mode)} · </>}{detail.difficulty} · {detail.durationMinutes} min · {new Date(detail.createdAt).toLocaleDateString()}
          </p>
        </div>
        <span className="text-2xl font-bold text-purple-300 tabular-nums">{detail.feedback.score}/10</span>
      </div>
      <NotCountedNote text={verdictNote(detail, verdictOn)} />
      <FeedbackBody feedback={detail.feedback} />

      <div className="mb-4">
        <ReportLink href={`/reports/interview/${detail.id}`} />
      </div>

      <h3 className="text-xs font-medium text-slate-500 uppercase tracking-wider mb-3">Transcript</h3>
      <Transcript turns={detail.turns} scores={detail.scores} showBest={showsBest(detail, roundsOn)} />
    </div>
  );
}
