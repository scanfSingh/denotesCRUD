import type { ReactNode, Ref } from "react";

const BUTTON =
  "min-h-11 w-full rounded-lg px-4 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 sm:w-auto";

export const BTN = {
  primary: `${BUTTON} bg-purple-600 text-white hover:bg-purple-500`,
  outline: `${BUTTON} border border-purple-500/30 text-purple-300 hover:bg-purple-500/10`,
  neutral: `${BUTTON} border border-white/[0.15] text-slate-200 hover:bg-white/[0.06]`,
};

interface Props {
  ref?: Ref<HTMLDivElement>;
  title?: string | null;
  message: string | null;
  /** Buttons under the message, outside the announced text. */
  children?: ReactNode;
  className?: string;
}

/** Always mounted, so a new message is announced; focusable from code. */
export default function MessageSlot({ ref, title, message, children, className = "" }: Props) {
  return (
    <div className={message || children ? className : ""}>
      <div
        ref={ref}
        role="status"
        tabIndex={-1}
        className="break-words rounded text-sm text-slate-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-500"
      >
        {message && title && <p className="mb-1 font-medium text-amber-200">{title}</p>}
        {message && <p>{message}</p>}
      </div>
      {children && <div className="mt-3 flex flex-wrap gap-2">{children}</div>}
    </div>
  );
}
