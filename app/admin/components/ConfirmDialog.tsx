"use client";

import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode, type RefObject } from "react";
import { BTN_DANGER, BTN_OUTLINE, BTN_PRIMARY } from "./ui";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "default" | "danger";
  /** While true, confirm/cancel/Escape/backdrop are all inert. */
  pending?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  /** Element focus returns to on close (falls back to the page h1 if unmounted). */
  returnFocusRef?: RefObject<HTMLElement | null>;
}

const FOCUSABLE = "button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex='-1'])";

/**
 * Shared confirmation dialog. role="dialog" (alertdialog for danger),
 * aria-modal, focus starts on Cancel, Tab is trapped, Escape and backdrop
 * click cancel, and focus returns to the opener on close.
 */
export default function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "default",
  pending = false,
  onConfirm,
  onCancel,
  returnFocusRef,
}: ConfirmDialogProps) {
  const titleId = useId();
  const descId = useId();
  const panelRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const pendingRef = useRef(pending);
  const cancelHandlerRef = useRef(onCancel);
  pendingRef.current = pending;
  cancelHandlerRef.current = onCancel;

  // Move focus in on open; give it back on close (or unmount).
  useEffect(() => {
    if (!open) return;
    cancelRef.current?.focus();
    return () => {
      const target = returnFocusRef?.current;
      if (target && target.isConnected) {
        target.focus();
      } else {
        document.querySelector<HTMLElement>("h1")?.focus();
      }
    };
    // returnFocusRef is a stable ref object.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // Keep focus inside the dialog when the buttons become disabled (pending).
  useEffect(() => {
    if (open && pending) panelRef.current?.focus();
  }, [open, pending]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: globalThis.KeyboardEvent) => {
      if (e.key === "Escape" && !pendingRef.current) {
        e.stopPropagation();
        cancelHandlerRef.current();
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (!open) return null;

  const trapTab = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const nodes = panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE);
    if (!nodes || nodes.length === 0) {
      e.preventDefault();
      return;
    }
    const first = nodes[0];
    const last = nodes[nodes.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || active === panelRef.current)) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && active === last) {
      e.preventDefault();
      first.focus();
    }
  };

  const danger = tone === "danger";

  return (
    <div
      data-testid="dialog-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/80 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget && !pending) onCancel();
      }}
    >
      <div
        ref={panelRef}
        role={danger ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
        tabIndex={-1}
        onKeyDown={trapTab}
        className={`w-full max-w-md rounded-xl border bg-slate-900 p-6 text-slate-100 shadow-xl outline-none ${
          danger ? "border-red-400" : "border-slate-600"
        }`}
      >
        <h2 id={titleId} className="text-lg font-bold">
          {title}
        </h2>
        <div id={descId} className="mt-2 text-sm leading-relaxed text-slate-300">
          {description}
        </div>
        <div className="mt-6 flex flex-wrap justify-end gap-3">
          <button type="button" ref={cancelRef} onClick={onCancel} disabled={pending} className={BTN_OUTLINE}>
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={pending}
            className={danger ? BTN_DANGER : BTN_PRIMARY}
          >
            {pending ? "Working..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
