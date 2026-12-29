"use client";

import { useEffect, useId, useRef } from "react";
import { BTN } from "./MessageSlot";

interface Props {
  title: string;
  description?: string;
  confirmLabel: string;
  busy?: boolean;
  onConfirm: () => void;
  /** Also called for Escape. The caller returns focus to the opener. */
  onCancel: () => void;
  className?: string;
}

/** Question inside the page, not modal. Focus starts on Cancel. */
export default function InlineConfirm({
  title,
  description,
  confirmLabel,
  busy = false,
  onConfirm,
  onCancel,
  className = "",
}: Props) {
  const id = useId();
  const cancelRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <div
      role="alertdialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-desc` : undefined}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.stopPropagation();
        onCancel();
      }}
      className={`bg-amber-500/10 ${className}`}
    >
      <p id={`${id}-title`} className="text-sm font-medium text-white">
        {title}
      </p>
      {description && (
        <p id={`${id}-desc`} className="mt-0.5 text-xs text-slate-300">
          {description}
        </p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <button ref={cancelRef} type="button" onClick={onCancel} className={BTN.neutral}>
          Cancel
        </button>
        <button
          type="button"
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onConfirm();
          }}
          className={BTN.primary}
        >
          {confirmLabel}
        </button>
      </div>
    </div>
  );
}
