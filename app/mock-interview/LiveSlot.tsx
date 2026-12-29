"use client";

import { useEffect, useRef, useState, type Ref } from "react";
import type { InterviewFailure } from "@/types/interview";
import { MESSAGES, feedbackButtonLabel } from "@/lib/interview/messages";
import InlineConfirm from "./InlineConfirm";
import type { LiveNotice, NoticeAction } from "./liveNotice";
import MessageSlot, { BTN } from "./MessageSlot";

interface Props {
  ref: Ref<HTMLDivElement>;
  scoring: boolean;
  timeUp: boolean;
  failure: InterviewFailure | null;
  notice: LiveNotice | null;
  /** Any other text. It is cleared by each request, so when set it is the newer one. */
  text: string | null;
  /** Answers on screen, used when the server sent no count. */
  answeredOnScreen: number;
  /** "feedback" arrives here after its confirmation. */
  onAction: (action: NoticeAction) => void;
}

/** The live interview's message with its next steps. */
export default function LiveSlot({ ref, scoring, timeUp, failure, notice, text, answeredOnScreen, onAction }: Props) {
  // Tied to one failure, so a later message never opens with the question.
  const [confirmingFor, setConfirmingFor] = useState<InterviewFailure | null>(null);
  const feedbackRef = useRef<HTMLButtonElement>(null);
  const confirming = failure !== null && confirmingFor === failure && !timeUp;
  const cancelledRef = useRef(false);
  // After Cancel the button is back: return focus to it.
  useEffect(() => {
    if (confirming || !cancelledRef.current) return;
    cancelledRef.current = false;
    feedbackRef.current?.focus();
  }, [confirming]);

  const buttons: Record<NoticeAction, { label: string; style: string }> = {
    "retry-question": { label: "Try again", style: BTN.primary },
    "retry-scoring": { label: "Try again", style: BTN.primary },
    feedback: {
      label: feedbackButtonLabel(failure?.answeredCount ?? answeredOnScreen),
      style: notice?.actions[0] === "feedback" ? BTN.primary : BTN.outline,
    },
    "open-report": { label: "Open report", style: BTN.primary },
    setup: { label: "Back to setup", style: BTN.neutral },
  };

  return (
    <MessageSlot
      ref={ref}
      title={timeUp && notice ? "Time's up" : null}
      message={scoring ? MESSAGES.preparing : (text ?? notice?.message ?? null)}
      className="border-t border-white/[0.06] px-5 py-3"
    >
      {!notice || scoring || notice.actions.length === 0 ? null : confirming ? (
        <InlineConfirm
          title={MESSAGES.confirmFinish}
          confirmLabel="Get feedback"
          onConfirm={() => onAction("feedback")}
          onCancel={() => {
            setConfirmingFor(null);
            cancelledRef.current = true;
          }}
          className="w-full rounded-lg px-4 py-3"
        />
      ) : (
        notice.actions.map((action) => (
          <button
            key={action}
            ref={action === "feedback" ? feedbackRef : undefined}
            type="button"
            onClick={() => (action === "feedback" && !timeUp ? setConfirmingFor(failure) : onAction(action))}
            className={buttons[action].style}
          >
            {buttons[action].label}
          </button>
        ))
      )}
    </MessageSlot>
  );
}
