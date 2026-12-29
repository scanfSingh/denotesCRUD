"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  closePastInterview,
  finishPastInterview,
  type InterviewDetail,
  type InterviewSummary,
} from "../interview-actions";
import type { InterviewFailure } from "@/types/interview";
import { MESSAGES, feedbackButtonLabel, scoringFailed } from "@/lib/interview/messages";
import { formatRoundModeLabel } from "@/lib/interview/rounds";
import InlineConfirm from "./InlineConfirm";
import MessageSlot, { BTN } from "./MessageSlot";

/** Id of the control that opens a finished interview, for returning focus. */
export const pastInterviewId = (id: string) => `past-interview-${id}`;

interface Props {
  /** False while a report covers the list; a running request is kept. */
  visible: boolean;
  sessions: InterviewSummary[];
  /** The unfinished interview open in this page. */
  openSessionId: string | null;
  recoveryOn: boolean;
  roundsOn: boolean;
  error: string | null;
  onOpen: (id: string) => void;
  onDetail: (detail: InterviewDetail) => void;
  /** Reads the list again. Must not reject. */
  onRefresh: () => Promise<void>;
}

type Known = Partial<Pick<InterviewSummary, "status" | "score" | "endedWithoutAnswers" | "answeredCount">>;
type FocusTarget = { id: string; to: "button" | "slot" };

/** What a reply told us wins over an older list; a finished row never goes back. */
function withKnown(s: InterviewSummary, known?: Known): InterviewSummary {
  if (!known || s.status === "completed") return s;
  return { ...s, ...known, answeredCount: Math.max(s.answeredCount, known.answeredCount ?? 0) };
}

const hasReport = (s: InterviewSummary) =>
  s.status === "completed" && typeof s.score === "number" && !s.endedWithoutAnswers;

export default function PastInterviews({
  visible,
  sessions,
  openSessionId,
  recoveryOn,
  roundsOn,
  error,
  onOpen,
  onDetail,
  onRefresh,
}: Props) {
  const baseId = useId();
  const [known, setKnown] = useState<Record<string, Known>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ id: string; text: string; untilReport: boolean } | null>(null);
  const [focus, setFocus] = useState<FocusTarget | null>(null);
  // Set at once, so a second click before the next render does nothing.
  const busyRef = useRef(false);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());
  const slotRefs = useRef(new Map<string, HTMLDivElement>());
  // The callbacks of the latest render, for replies that arrive later.
  const callbacks = useRef({ onDetail, onRefresh });
  callbacks.current = { onDetail, onRefresh };

  useEffect(() => {
    if (!focus) return;
    const target = focus.to === "button" ? buttonRefs.current.get(focus.id) : undefined;
    (target ?? slotRefs.current.get(focus.id))?.focus();
    setFocus(null);
  }, [focus]);

  const track =
    <T extends HTMLElement>(map: React.RefObject<Map<string, T>>, id: string) =>
    (el: T | null) => {
      if (el) map.current.set(id, el);
      else map.current.delete(id);
    };

  /** False once the user has moved on to something else. */
  const focusIsHere = (id: string) =>
    document.activeElement === document.body || Boolean(rowRefs.current.get(id)?.contains(document.activeElement));

  const learn = (id: string, facts: Known) => setKnown((prev) => ({ ...prev, [id]: { ...prev[id], ...facts } }));

  async function run(s: InterviewSummary) {
    if (busyRef.current) return;
    busyRef.current = true;
    const { id } = s;
    const finishing = s.answeredCount > 0;
    setConfirmingId(null);
    setNotice(null);
    setPendingId(id);
    setFocus({ id, to: "button" });

    let failure: InterviewFailure | null = null;
    let report: InterviewDetail | null = null;
    try {
      if (finishing) {
        const result = await finishPastInterview(id);
        if (!result.success) failure = result;
        else if ("detail" in result) report = result.detail;
      } else {
        const result = await closePastInterview(id);
        if (!result.success) failure = result;
      }
    } catch {
      failure = finishing
        ? { success: false, code: "SCORING_FAILED", error: scoringFailed() }
        : { success: false, code: "CLOSE_FAILED", error: MESSAGES.closeFailed };
    }

    const wasHere = focusIsHere(id);
    if (report) {
      learn(id, { status: "completed", score: report.feedback.score });
      callbacks.current.onDetail(report);
    } else if (failure) {
      if (failure.answeredCount !== undefined) learn(id, { answeredCount: failure.answeredCount });
      setNotice({ id, text: failure.error, untilReport: finishing });
    } else {
      learn(id, { status: "completed", endedWithoutAnswers: true });
      setNotice({ id, text: MESSAGES.closed, untilReport: false });
    }
    // Signed out, the list would come back empty and hide the message.
    if (failure?.code !== "UNAUTHORIZED") await callbacks.current.onRefresh();
    busyRef.current = false;
    setPendingId(null);
    if (!report && wasHere && focusIsHere(id)) setFocus({ id, to: "button" });
  }

  function handleClick(s: InterviewSummary) {
    if (busyRef.current) return;
    const timeLeft = new Date(s.createdAt).getTime() + s.durationMinutes * 60_000 - Date.now();
    if (timeLeft > 0) {
      setNotice(null);
      setConfirmingId(s.id);
    } else void run(s);
  }

  if (!visible || sessions.length === 0) return null;

  return (
    <div>
      <p className="mb-3 text-xs font-medium uppercase tracking-wider text-slate-400">Past interviews</p>
      {error && (
        <p role="alert" className="mb-2 text-xs text-red-400">
          {error}
        </p>
      )}
      <div className="flex flex-col gap-2">
        {sessions.map((raw) => {
          const s = withKnown(raw, known[raw.id]);
          const infoId = `${baseId}-${s.id}`;
          const recoverable = s.status === "in_progress" && recoveryOn && s.id !== openSessionId;
          const finishing = s.answeredCount > 0;
          const pending = pendingId === s.id;
          const confirming = recoverable && confirmingId === s.id;
          const shown = notice?.id === s.id && !(notice.untilReport && hasReport(s)) ? notice.text : null;
          const info = (
            <div id={infoId} className="min-w-0 break-words">
              <p className="text-sm text-white">{s.role}</p>
              <p className="text-xs capitalize text-slate-400">
                {roundsOn && <>{formatRoundModeLabel(s.round, s.mode)} · </>}
                {s.difficulty} · {s.durationMinutes} min · {new Date(s.createdAt).toLocaleDateString()}
              </p>
            </div>
          );
          return (
            <div
              key={s.id}
              ref={track(rowRefs, s.id)}
              className="rounded-lg border border-white/[0.08] bg-white/[0.04]"
            >
              {hasReport(s) ? (
                <button
                  id={pastInterviewId(s.id)}
                  type="button"
                  onClick={() => onOpen(s.id)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg px-4 py-3 text-left hover:bg-white/[0.07] focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
                >
                  {info}
                  <span className="shrink-0 text-sm font-bold tabular-nums text-purple-300">{s.score}/10</span>
                </button>
              ) : (
                <div className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
                  {info}
                  <div className="flex shrink-0 flex-col gap-2 sm:items-end">
                    <span className="text-xs text-slate-400">
                      {s.endedWithoutAnswers
                        ? "Ended - no answers"
                        : s.status === "completed"
                          ? "Completed"
                          : recoverable
                            ? "Not finished"
                            : "In progress"}
                    </span>
                    {recoverable && !confirming && (
                      <div className="flex flex-wrap gap-2">
                        <button
                          ref={track(buttonRefs, s.id)}
                          type="button"
                          aria-describedby={infoId}
                          aria-disabled={pendingId !== null || undefined}
                          onClick={() => handleClick(s)}
                          className={finishing ? BTN.outline : BTN.neutral}
                        >
                          {finishing
                            ? pending
                              ? MESSAGES.preparing
                              : feedbackButtonLabel(s.answeredCount)
                            : pending
                              ? "Closing..."
                              : "Close interview"}
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              )}
              {confirming && (
                <InlineConfirm
                  title={finishing ? MESSAGES.confirmFinish : MESSAGES.confirmClose}
                  confirmLabel={finishing ? "Get feedback" : "Close interview"}
                  busy={pendingId !== null}
                  onConfirm={() => void run(s)}
                  onCancel={() => {
                    setConfirmingId(null);
                    setFocus({ id: s.id, to: "button" });
                  }}
                  className="px-4 py-3"
                />
              )}
              <MessageSlot
                ref={track(slotRefs, s.id)}
                message={pending && finishing ? MESSAGES.preparing : shown}
                className="px-4 pb-3 pt-1"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
