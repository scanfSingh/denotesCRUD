"use client";

import { FOCUS } from "./ui";

interface SwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
  /** Accessible name, e.g. "Interview: Mock interviews". */
  label: string;
  disabled?: boolean;
}

/** Accessible on/off switch: a button with role="switch", 44px hit area, text state. */
export default function Switch({ checked, onChange, label, disabled = false }: SwitchProps) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`inline-flex min-h-11 items-center gap-2 rounded-lg px-1 disabled:cursor-not-allowed disabled:opacity-60 ${FOCUS}`}
    >
      <span aria-hidden="true" className="w-7 text-right text-xs font-semibold text-slate-200">
        {checked ? "On" : "Off"}
      </span>
      <span
        aria-hidden="true"
        className={`flex h-7 w-12 items-center rounded-md border p-0.5 ${
          checked ? "justify-end border-indigo-400 bg-indigo-500" : "justify-start border-slate-500 bg-slate-700"
        }`}
      >
        <span className={`block h-5 w-5 rounded-sm ${checked ? "bg-white" : "bg-slate-300"}`} />
      </span>
    </button>
  );
}
