"use client";

import { useRef, useState } from "react";
import ShareReportCardDialog from "./ShareReportCardDialog";

const secondaryBtn =
  "inline-flex items-center justify-center min-h-11 rounded-lg border border-indigo-400 px-4 text-sm font-medium text-indigo-200 hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400";

export default function ShareReportCardButton() {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const close = () => {
    setOpen(false);
    // Return focus once the dialog has unmounted.
    setTimeout(() => triggerRef.current?.focus(), 0);
  };

  return (
    <>
      <button ref={triggerRef} type="button" onClick={() => setOpen(true)} aria-haspopup="dialog" className={secondaryBtn}>
        Share my report card
      </button>
      {open && <ShareReportCardDialog onClose={close} />}
    </>
  );
}
