"use client";

import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { FOCUS_RING } from "./styles";

interface SubjectOptionsMenuProps {
  onAdd: () => void;
  /** Present only when a real subject is selected. */
  onEdit?: () => void;
  onDelete?: () => void;
}

const ITEM = `flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm text-gray-800 dark:text-gray-200 hover:bg-gray-100 dark:hover:bg-gray-700 md:min-h-9 ${FOCUS_RING}`;

/** Disclosure menu behind the "Subject options" button. */
export default function SubjectOptionsMenu({ onAdd, onEdit, onDelete }: SubjectOptionsMenuProps) {
  const uid = useId();
  const menuId = `${uid}-menu`;
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  const items = (): HTMLButtonElement[] =>
    Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]') ?? []);

  const close = (refocus: boolean) => {
    setOpen(false);
    if (refocus) triggerRef.current?.focus();
  };

  useEffect(() => {
    if (!open) return;
    items()[0]?.focus();
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target as Node;
      if (!menuRef.current?.contains(target) && !triggerRef.current?.contains(target)) setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [open]);

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === "Escape") {
      e.preventDefault();
      close(true);
      return;
    }
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    e.preventDefault();
    const list = items();
    const index = list.indexOf(document.activeElement as HTMLButtonElement);
    const nextIndex = e.key === "ArrowDown" ? (index + 1) % list.length : (index - 1 + list.length) % list.length;
    list[nextIndex]?.focus();
  };

  const run = (action?: () => void) => () => {
    close(false);
    action?.();
  };

  return (
    <div className="relative" onKeyDown={onKeyDown}>
      <button
        ref={triggerRef}
        type="button"
        aria-label="Subject options"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={menuId}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-gray-500 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700 hover:text-gray-900 dark:hover:text-white md:min-h-9 md:min-w-9 ${FOCUS_RING}`}
      >
        <svg aria-hidden="true" className="h-4 w-4" fill="currentColor" viewBox="0 0 20 20">
          <circle cx="10" cy="4" r="1.5" />
          <circle cx="10" cy="10" r="1.5" />
          <circle cx="10" cy="16" r="1.5" />
        </svg>
      </button>
      <div
        ref={menuRef}
        id={menuId}
        role="menu"
        aria-label="Subject menu"
        hidden={!open}
        className="absolute right-0 z-30 mt-1 w-44 rounded-lg border border-gray-200 dark:border-gray-700 bg-white dark:bg-gray-800 p-1 shadow-lg"
      >
        {open && (
          <>
            <button type="button" role="menuitem" onClick={run(onAdd)} className={ITEM}>
              Add Subject
            </button>
            {onEdit && (
              <button type="button" role="menuitem" onClick={run(onEdit)} className={ITEM}>
                Edit subject
              </button>
            )}
            {onDelete && (
              <button type="button" role="menuitem" onClick={run(onDelete)} className={`${ITEM} !text-red-600 dark:!text-red-400`}>
                Delete subject
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
