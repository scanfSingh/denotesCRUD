"use client";

import { useEffect, useId, useRef, useState } from "react";
import {
  closePastInterview,
  finishPastInterview,
  type InterviewDetail,
  type InterviewSummary,
} from "../interview-actions";
import type { InterviewFailure } from "@/types/interview";
import { MESSAGES, continueLabel, feedbackButtonLabel, scoringFailed } from "@/lib/interview/messages";
import { formatRoundModeLabel } from "@/lib/interview/rounds";
import InlineConfirm from "./InlineConfirm";
import MessageSlot, { BTN } from "./MessageSlot";

/** Id of the control that opens a finished interview, for returning focus. */
export const pastInterviewId = (id: string) => `past-interview-${id}`;

interface Props {
  /** False while a report covers the list; a running request is kept. */
  visible: boolean;
  sessions: InterviewSummary[];
  /** When `sessions` arrived, by this device's clock. */
  receivedAt: number;
  /** The unfinished interview open in this page. */
  openSessionId: string | null;
  recoveryOn: boolean;
  roundsOn: boolean;
  error: string | null;
  onOpen: (id: string) => void;
  onDetail: (detail: InterviewDetail) => void;
  /** Reads the list again. Must not reject. */
  onRefresh: () => Promise<void>;
  /** No interview is open or starting in this page. */
  continueOn: boolean;
  /** Resolves to the failure to show, or null when it opened or no longer matters. Never rejects. */
  onContinue: (id: string) => Promise<InterviewFailure | null>;
}

type Known = Partial<
  Pick<
    InterviewSummary,
    "status" | "score" | "endedWithoutAnswers" | "answeredCount" | "remainingMs" | "canContinue"
  >
>;
/** "continue" falls back to the other button, and both to the slot. */
type FocusTarget = { id: string; to: "continue" | "button" | "slot" };

/** What a reply told us wins over an older list; a finished row never goes back. */
function withKnown(s: InterviewSummary, known?: Known): InterviewSummary {
  if (!known || s.status === "completed") return s;
  return { ...s, ...known, answeredCount: Math.max(s.answeredCount, known.answeredCount ?? 0) };
}

const hasReport = (s: InterviewSummary) =>
  s.status === "completed" && typeof s.score === "number" && !s.endedWithoutAnswers;

/** What a refused Continue says about the row. */
function factsOf({ code, answeredCount }: InterviewFailure): Known {
  return {
    ...(answeredCount !== undefined ? { answeredCount } : {}),
    ...(code === "TIME_UP" ? { remainingMs: 0 } : {}),
    ...(code === "NOT_CONTINUABLE" ? { canContinue: false } : {}),
    ...(code === "ALREADY_FINISHED" ? { status: "completed" } : {}),
    ...(code === "ALREADY_FINISHED" && answeredCount === 0 ? { endedWithoutAnswers: true } : {}),
  };
}

export default function PastInterviews({
  visible,
  sessions,
  receivedAt,
  openSessionId,
  recoveryOn,
  roundsOn,
  error,
  onOpen,
  onDetail,
  onRefresh,
  continueOn,
  onContinue,
}: Props) {
  const baseId = useId();
  const [known, setKnown] = useState<Record<string, Known>>({});
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [pending, setPending] = useState<{ id: string; action: "finish" | "continue" } | null>(null);
  const [notice, setNotice] = useState<{ id: string; text: string; untilReport: boolean } | null>(null);
  const [focus, setFocus] = useState<FocusTarget | null>(null);
  // Drives the countdown; older than the list until the first tick.
  const [now, setNow] = useState(0);
  // Set at once, so a second click before the next render does nothing.
  const busyRef = useRef(false);
  const rowRefs = useRef(new Map<string, HTMLDivElement>());
  const buttonRefs = useRef(new Map<string, HTMLButtonElement>());
  const continueRefs = useRef(new Map<string, HTMLButtonElement>());
  const slotRefs = useRef(new Map<string, HTMLDivElement>());
  // The callbacks of the latest render, for replies that arrive later.
  const callbacks = useRef({ onDetail, onRefresh });
  callbacks.current = { onDetail, onRefresh };

  /** The server's time left, less what has passed on this device since the list arrived. */
  const leftAt = (s: InterviewSummary, at: number) => s.remainingMs - Math.max(0, at - receivedAt);
  const isRecoverable = (s: InterviewSummary) =>
    s.status === "in_progress" && recoveryOn && s.id !== openSessionId;
  const offersContinue = (s: InterviewSummary, at: number) =>
    isRecoverable(s) &&
    continueOn &&
    s.canContinue &&
    (leftAt(s, at) > 0 || (pending?.id === s.id && pending.action === "continue"));
  const rows = sessions.map((s) => withKnown(s, known[s.id]));

  const tickRef = useRef(() => {});
  tickRef.current = () => {
    const at = Date.now();
    const focused = rows.find((s) => continueRefs.current.get(s.id) === document.activeElement);
    if (focused && !offersContinue(focused, at)) setFocus({ id: focused.id, to: "button" });
    setNow(at);
  };
  const counting = visible && rows.some((s) => offersContinue(s, now) && leftAt(s, now) > 0);
  useEffect(() => {
    if (!counting) return;
    tickRef.current();
    const interval = setInterval(() => tickRef.current(), 1000);
    return () => clearInterval(interval);
  }, [counting]);

  useEffect(() => {
    if (!focus) return;
    const target = focus.to === "continue" ? continueRefs.current.get(focus.id) : undefined;
    const button = focus.to !== "slot" ? buttonRefs.current.get(focus.id) : undefined;
    (target ?? button ?? slotRefs.current.get(focus.id))?.focus();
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
    setPending({ id, action: "finish" });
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
    setPending(null);
    if (!report && wasHere && focusIsHere(id)) setFocus({ id, to: "button" });
  }

  async function runContinue({ id }: InterviewSummary) {
    if (busyRef.current) return;
    busyRef.current = true;
    setConfirmingId(null);
    setNotice(null);
    setPending({ id, action: "continue" });
    setFocus({ id, to: "continue" });

    const failure = await onContinue(id);
    const wasHere = focusIsHere(id);
    if (failure) {
      learn(id, factsOf(failure));
      setNotice({ id, text: failure.error, untilReport: failure.code !== "ALREADY_FINISHED" });
      if (failure.code !== "UNAUTHORIZED") await callbacks.current.onRefresh();
    }
    busyRef.current = false;
    setPending(null);
    if (failure && wasHere && focusIsHere(id)) setFocus({ id, to: "continue" });
  }

  function handleClick(s: InterviewSummary) {
    if (busyRef.current) return;
    if (leftAt(s, Date.now()) > 0) {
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
        {rows.map((s) => {
          const infoId = `${baseId}-${s.id}`;
          const recoverable = isRecoverable(s);
          const continuable = offersContinue(s, now);
          const finishing = s.answeredCount > 0;
          const action = pending?.id === s.id ? pending.action : null;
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
                <div
                  className={`flex flex-col gap-2 px-4 py-3 ${
                    continuable
                      ? "md:flex-row md:items-center md:justify-between md:gap-4"
                      : "sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                  }`}
                >
                  {info}
                  <div className={`flex shrink-0 flex-col gap-2 ${continuable ? "md:items-end" : "sm:items-end"}`}>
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
                        {continuable && (
                          <button
                            ref={track(continueRefs, s.id)}
                            type="button"
                            aria-describedby={infoId}
                            aria-disabled={pending !== null || undefined}
                            onClick={() => void runContinue(s)}
                            className={BTN.primary}
                          >
                            {action === "continue" ? MESSAGES.opening : continueLabel(leftAt(s, now))}
                          </button>
                        )}
                        <button
                          ref={track(buttonRefs, s.id)}
                          type="button"
                          aria-describedby={infoId}
                          aria-disabled={pending !== null || undefined}
                          onClick={() => handleClick(s)}
                          className={finishing ? BTN.outline : BTN.neutral}
                        >
                          {finishing
                            ? action === "finish"
                              ? MESSAGES.preparing
                              : feedbackButtonLabel(s.answeredCount)
                            : action === "finish"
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
                  busy={pending !== null}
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
                message={action === "finish" && finishing ? MESSAGES.preparing : shown}
                className="px-4 pb-3 pt-1"
              />
            </div>
          );
        })}
      </div>
    </div>
  );
}
